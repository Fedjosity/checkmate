import { db } from '../config/firebase.config';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';

const MAX_TX_PAGE = 50;
const MAX_TX_LIMIT = 100;

export interface WalletTransactionRecord {
  id: string;
  uid: string;
  type: string;
  crownsAmount: number;
  usdAmount?: number;
  status: string;
  provider?: string;
  providerRef?: string | null;
  description?: string;
  createdAt: string;
  completedAt?: string | null;
}

function assertPositiveIntegerCrowns(crowns: number, operation: string): void {
  if (!Number.isInteger(crowns) || crowns <= 0) {
    throw new AppError(`Invalid Crown amount for ${operation}`, 400);
  }
}

function assertValidTxRef(txRef: string): void {
  if (!txRef || txRef.length > 128 || txRef.includes('/')) {
    throw new AppError('Invalid transaction reference', 400);
  }
}

export function parseIntegerBalance(raw: unknown): number {
  const num = Number(raw ?? 0);
  if (!Number.isFinite(num)) {
    throw new AppError('Corrupted wallet balance state detected', 500);
  }
  return Math.floor(num);
}

/**
 * Credit Crowns to a user's wallet atomically with durable Firestore idempotency.
 */
export async function creditWallet(
  uid: string,
  crowns: number,
  txRef: string,
  txType: string = 'crown_purchase',
  description: string = `${crowns} Crowns credited`
): Promise<number> {
  assertPositiveIntegerCrowns(crowns, txType);
  assertValidTxRef(txRef);
  const userRef = db.collection('users').doc(uid);
  const txDocRef = db.collection('transactions').doc(txRef);
  const nowIso = new Date().toISOString();

  const newBalance = await db.runTransaction(async (t) => {
    const [userDoc, existingTx] = await Promise.all([t.get(userRef), t.get(txDocRef)]);
    if (!userDoc.exists) throw new AppError('User not found', 404);

    const userData = userDoc.data() ?? {};
    const currentBalance = parseIntegerBalance(userData.wallet?.availableBalance);

    if (existingTx.exists) {
      const existingData = existingTx.data() ?? {};
      if (existingData.uid !== uid) {
        throw new AppError('Transaction reference ownership mismatch', 403);
      }
      if (existingData.status === 'complete' || existingData.status === 'completed') {
        return currentBalance;
      }
      throw new AppError(`Cannot credit transaction in state ${String(existingData.status)}`, 409);
    }

    const updatedBalance = currentBalance + crowns;
    t.update(userRef, { 'wallet.availableBalance': updatedBalance });
    t.set(txDocRef, {
      uid,
      type: txType,
      crownsAmount: crowns,
      usdAmount: crowns,
      status: 'complete',
      provider: 'internal',
      providerRef: null,
      description,
      createdAt: nowIso,
      completedAt: nowIso,
    });

    return updatedBalance;
  });

  logger.info('Wallet credited', { uid, crowns, txRef, newBalance });
  return newBalance;
}

/**
 * Debit Crowns from a user's wallet atomically with durable Firestore idempotency.
 */
export async function debitWallet(
  uid: string,
  crowns: number,
  txRef: string,
  txType: string = 'withdrawal'
): Promise<number> {
  assertPositiveIntegerCrowns(crowns, txType);
  assertValidTxRef(txRef);
  const userRef = db.collection('users').doc(uid);
  const txDocRef = db.collection('transactions').doc(txRef);
  const nowIso = new Date().toISOString();

  const newBalance = await db.runTransaction(async (t) => {
    const [userDoc, existingTx] = await Promise.all([t.get(userRef), t.get(txDocRef)]);
    if (!userDoc.exists) throw new AppError('User not found', 404);

    const userData = userDoc.data() ?? {};
    const currentBalance = parseIntegerBalance(userData.wallet?.availableBalance);

    if (existingTx.exists) {
      const existingData = existingTx.data() ?? {};
      if (existingData.uid !== uid) {
        throw new AppError('Transaction reference ownership mismatch', 403);
      }
      throw new AppError('Duplicate debit transaction reference', 409);
    }

    if (currentBalance < crowns) {
      throw new AppError('Insufficient Crown balance', 400);
    }

    const updatedBalance = currentBalance - crowns;
    t.update(userRef, { 'wallet.availableBalance': updatedBalance });
    t.set(txDocRef, {
      uid,
      type: txType,
      crownsAmount: -crowns,
      usdAmount: crowns,
      status: 'pending',
      provider: 'flutterwave',
      providerRef: null,
      description: `${crowns} Crowns withdrawal`,
      createdAt: nowIso,
      completedAt: null,
    });

    return updatedBalance;
  });

  logger.info('Wallet debited', { uid, crowns, txRef, newBalance });
  return newBalance;
}

/**
 * Credit Crowns from a pending deposit atomically inside a single Firestore transaction.
 */
export async function creditCrownsFromDeposit(
  uid: string,
  txRef: string
): Promise<number> {
  assertValidTxRef(txRef);
  const userRef = db.collection('users').doc(uid);
  const txDocRef = db.collection('transactions').doc(txRef);
  const nowIso = new Date().toISOString();

  const result = await db.runTransaction(async (t) => {
    const [userDoc, txDoc] = await Promise.all([t.get(userRef), t.get(txDocRef)]);
    if (!txDoc.exists) throw new AppError('Transaction not found', 404);
    if (!userDoc.exists) throw new AppError('User not found', 404);

    const txData = txDoc.data() ?? {};
    const userData = userDoc.data() ?? {};
    const currentBalance = parseIntegerBalance(userData.wallet?.availableBalance);

    if (txData.uid !== uid) {
      throw new AppError('Transaction ownership mismatch', 403);
    }
    if (txData.status === 'complete' || txData.status === 'completed') {
      return { newBalance: currentBalance, alreadyCredited: true, crowns: 0 };
    }
    if (txData.status !== 'pending') {
      throw new AppError(`Cannot credit deposit in status ${String(txData.status)}`, 409);
    }

    const crowns = parseIntegerBalance(txData.crownsAmount);
    assertPositiveIntegerCrowns(crowns, 'crown_purchase');

    const updatedBalance = currentBalance + crowns;
    t.update(userRef, { 'wallet.availableBalance': updatedBalance });
    t.update(txDocRef, {
      status: 'complete',
      completedAt: nowIso,
    });

    return { newBalance: updatedBalance, alreadyCredited: false, crowns };
  });

  if (result.alreadyCredited) {
    logger.warn('Deposit already credited, skipping', { txRef, uid });
  } else {
    logger.info('Deposit credited atomically', {
      uid,
      txRef,
      crowns: result.crowns,
      newBalance: result.newBalance,
    });
  }

  return result.newBalance;
}

/**
 * Get bounded paginated transactions for a user.
 */
export async function getTransactions(
  uid: string,
  page: number = 1,
  limit: number = 20
): Promise<{ transactions: WalletTransactionRecord[]; total: number }> {
  const safePage = Math.min(MAX_TX_PAGE, Math.max(1, Math.floor(page)));
  const safeLimit = Math.min(MAX_TX_LIMIT, Math.max(1, Math.floor(limit)));
  const txCollection = db.collection('transactions');

  const countSnap = await txCollection.where('uid', '==', uid).count().get();
  const total = countSnap.data().count;

  const offset = (safePage - 1) * safeLimit;
  const snap = await txCollection
    .where('uid', '==', uid)
    .orderBy('createdAt', 'desc')
    .offset(offset)
    .limit(safeLimit)
    .get();

  const transactions: WalletTransactionRecord[] = snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<WalletTransactionRecord, 'id'>),
  }));

  return { transactions, total };
}

/**
 * Escrow Crowns for matchmaking atomically with durable idempotency.
 */
export async function escrowCrowns(
  uid: string,
  crowns: number,
  txRef: string,
  txType: string = 'match_escrow'
): Promise<{ available: number; staked: number }> {
  assertPositiveIntegerCrowns(crowns, txType);
  assertValidTxRef(txRef);
  const userRef = db.collection('users').doc(uid);
  const txDocRef = db.collection('transactions').doc(txRef);
  const nowIso = new Date().toISOString();

  const balances = await db.runTransaction(async (t) => {
    const [userDoc, existingTx] = await Promise.all([t.get(userRef), t.get(txDocRef)]);
    if (!userDoc.exists) throw new AppError('User not found', 404);

    const userData = userDoc.data() ?? {};
    const availableBalance = parseIntegerBalance(userData.wallet?.availableBalance);
    const stakedBalance = parseIntegerBalance(userData.wallet?.stakedBalance);

    if (existingTx.exists) {
      if (existingTx.data()?.uid !== uid) {
        throw new AppError('Transaction reference ownership mismatch', 403);
      }
      return { available: availableBalance, staked: stakedBalance };
    }

    if (availableBalance < crowns) {
      throw new AppError('Insufficient Crown balance', 400);
    }

    const newAvailable = availableBalance - crowns;
    const newStaked = stakedBalance + crowns;

    t.update(userRef, {
      'wallet.availableBalance': newAvailable,
      'wallet.stakedBalance': newStaked,
    });
    t.set(txDocRef, {
      uid,
      type: txType,
      crownsAmount: -crowns,
      usdAmount: 0,
      status: 'complete',
      provider: 'internal',
      providerRef: null,
      description: `${crowns} Crowns escrowed for match`,
      createdAt: nowIso,
      completedAt: nowIso,
    });

    return { available: newAvailable, staked: newStaked };
  });

  logger.info('Crowns escrowed', { uid, crowns, txRef, balances });
  return balances;
}

/**
 * Release escrowed Crowns atomically with required deterministic txRef.
 * Never mints Crowns: throws 409 if stakedBalance < crowns.
 */
export async function releaseEscrow(
  uid: string,
  crowns: number,
  txRef: string
): Promise<{ available: number; staked: number }> {
  assertPositiveIntegerCrowns(crowns, 'escrow_release');
  assertValidTxRef(txRef);
  const userRef = db.collection('users').doc(uid);
  const txDocRef = db.collection('transactions').doc(txRef);
  const nowIso = new Date().toISOString();

  const balances = await db.runTransaction(async (t) => {
    const [userDoc, existingTx] = await Promise.all([t.get(userRef), t.get(txDocRef)]);
    if (!userDoc.exists) throw new AppError('User not found', 404);

    const userData = userDoc.data() ?? {};
    const availableBalance = parseIntegerBalance(userData.wallet?.availableBalance);
    const stakedBalance = parseIntegerBalance(userData.wallet?.stakedBalance);

    if (existingTx.exists) {
      if (existingTx.data()?.uid !== uid) {
        throw new AppError('Transaction reference ownership mismatch', 403);
      }
      return { available: availableBalance, staked: stakedBalance };
    }

    if (stakedBalance < crowns) {
      throw new AppError('Insufficient staked balance to release', 409);
    }

    const newAvailable = availableBalance + crowns;
    const newStaked = stakedBalance - crowns;

    t.update(userRef, {
      'wallet.availableBalance': newAvailable,
      'wallet.stakedBalance': newStaked,
    });
    t.set(txDocRef, {
      uid,
      type: 'escrow_release',
      crownsAmount: crowns,
      usdAmount: 0,
      status: 'complete',
      provider: 'internal',
      providerRef: null,
      description: `${crowns} Crowns released from escrow`,
      createdAt: nowIso,
      completedAt: nowIso,
    });

    return { available: newAvailable, staked: newStaked };
  });

  logger.info('Escrow released', { uid, crowns, txRef, balances });
  return balances;
}
