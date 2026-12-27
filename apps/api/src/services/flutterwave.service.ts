import crypto from 'crypto';
import { env } from '../config/env.config';
import { convertUSDToLocal } from './exchangeRate.service';
import { logger } from '../utils/logger';
import { AppError } from '../utils/errors';
import { timingSafeStringEqual } from '../utils/crypto';

const FETCH_TIMEOUT_MS = 15_000;

interface FlwTransferResponse {
  status?: string;
  message?: string;
  data?: { id?: number | string };
}

interface FlwResolveResponse {
  status?: string;
  data?: { account_name?: string };
}

interface FlwClient {
  Transfer: {
    initiate: (payload: Record<string, unknown>) => Promise<FlwTransferResponse>;
  };
  Misc: {
    verify_Account: (payload: {
      account_number: string;
      account_bank: string;
    }) => Promise<FlwResolveResponse>;
  };
}

let flwInstance: FlwClient | null = null;

function requireFlwSecretKey(): string {
  if (!env.FLW_SECRET_KEY) {
    throw new AppError('Payment service unavailable', 503);
  }
  return env.FLW_SECRET_KEY;
}

function getFlw(): FlwClient {
  if (!flwInstance) {
    if (!env.FLW_PUBLIC_KEY || !env.FLW_SECRET_KEY) {
      throw new AppError('Payment service unavailable', 503);
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const FlwModule = require('flutterwave-node-v3') as new (
        pubKey: string,
        secKey: string
      ) => FlwClient;
      flwInstance = new FlwModule(env.FLW_PUBLIC_KEY, env.FLW_SECRET_KEY);
    } catch (err: unknown) {
      logger.error('Flutterwave SDK initialization failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      throw new AppError('Payment service unavailable', 503);
    }
  }
  return flwInstance;
}

async function parseJsonSafe<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Upstream returned non-JSON response (${response.status})`);
  }
}

export interface InitiatePaymentParams {
  uid: string;
  email: string;
  displayName: string;
  bundleId: string;
  crowns: number;
  priceWithFeeUSD: number;
  currency: string;
  txRef: string;
}

export async function initiatePayment(params: InitiatePaymentParams): Promise<{
  paymentLink: string;
  txRef: string;
}> {
  const secretKey = requireFlwSecretKey();
  const localAmount = convertUSDToLocal(params.priceWithFeeUSD, params.currency);
  if (!Number.isFinite(localAmount) || localAmount <= 0) {
    throw new AppError('Invalid payment amount', 400);
  }

  const payload = {
    tx_ref: params.txRef,
    amount: Number(localAmount.toFixed(2)),
    currency: params.currency,
    redirect_url: `${env.WEB_URL}/wallet?deposit=complete`,
    customer: {
      email: params.email,
      name: params.displayName,
    },
    customizations: {
      title: `CheckMate — ${params.crowns} Crowns`,
      description: `${params.crowns} CheckMate Crowns`,
      logo: `${env.WEB_URL}/Crown Coin Logo Official.png`,
    },
    meta: {
      uid: params.uid,
      bundleId: params.bundleId,
      crowns: params.crowns,
    },
  };

  try {
    const response = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    const data = await parseJsonSafe<{
      status?: string;
      message?: string;
      data?: { link?: string };
    }>(response);

    if (response.ok && data.status === 'success' && data.data?.link) {
      return { paymentLink: data.data.link, txRef: params.txRef };
    }

    throw new Error(data.message || 'No payment link returned');
  } catch (err: unknown) {
    logger.error('Flutterwave payment initiation failed', {
      error: err instanceof Error ? err.message : String(err),
      txRef: params.txRef,
    });
    throw new AppError('Payment initiation failed. Please try again.', 502);
  }
}

export interface VerifiedFlutterwaveTx {
  id: number | string;
  txRef: string;
  status: string;
  amount: number;
  currency: string;
}

/**
 * Server-side re-verification against Flutterwave v3 /transactions/:id/verify.
 */
export async function verifyFlutterwaveTransaction(
  transactionId: string | number
): Promise<VerifiedFlutterwaveTx> {
  const secretKey = requireFlwSecretKey();

  try {
    const safeId = encodeURIComponent(String(transactionId));
    const response = await fetch(`https://api.flutterwave.com/v3/transactions/${safeId}/verify`, {
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    const body = await parseJsonSafe<{
      status?: string;
      data?: {
        id?: number | string;
        tx_ref?: string;
        status?: string;
        amount?: number;
        currency?: string;
      };
    }>(response);

    if (!response.ok || body.status !== 'success' || !body.data) {
      throw new AppError('Could not verify Flutterwave transaction', 502);
    }

    return {
      id: body.data.id ?? transactionId,
      txRef: body.data.tx_ref ?? '',
      status: body.data.status ?? '',
      amount: Number(body.data.amount ?? 0),
      currency: body.data.currency ?? '',
    };
  } catch (err: unknown) {
    if (err instanceof AppError) throw err;
    logger.error('Flutterwave transaction verify failed', {
      error: err instanceof Error ? err.message : String(err),
      transactionId,
    });
    throw new AppError('Transaction verification failed', 502);
  }
}

export interface InitiateTransferParams {
  uid: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  amountUSD: number;
  currency: string;
  reference: string;
}

export async function initiateTransfer(params: InitiateTransferParams): Promise<{
  transferId: string;
}> {
  const flw = getFlw();
  const localAmount = convertUSDToLocal(params.amountUSD, params.currency);
  if (!Number.isFinite(localAmount) || localAmount <= 0) {
    throw new AppError('Invalid withdrawal amount', 400);
  }

  try {
    const response = await flw.Transfer.initiate({
      account_bank: params.bankCode,
      account_number: params.accountNumber,
      amount: Number(localAmount.toFixed(2)),
      currency: params.currency,
      narration: 'CheckMate Winnings',
      reference: params.reference,
      callback_url: `${env.API_URL}/webhooks/flutterwave`,
      debit_currency: 'USD',
    });

    // flutterwave-node-v3 often resolves with status: 'error' instead of throwing
    if (response?.status !== 'success' || !response.data?.id) {
      logger.error('Flutterwave transfer rejected', {
        status: response?.status,
        message: response?.message,
        reference: params.reference,
      });
      throw new AppError('Withdrawal initiation failed. Please try again.', 502);
    }

    return { transferId: String(response.data.id) };
  } catch (err: unknown) {
    if (err instanceof AppError) throw err;
    logger.error('Flutterwave transfer failed', {
      error: err instanceof Error ? err.message : String(err),
      reference: params.reference,
    });
    throw new AppError('Withdrawal initiation failed. Please try again.', 502);
  }
}

export async function resolveAccount(
  bankCode: string,
  accountNumber: string
): Promise<{ accountName: string }> {
  const flw = getFlw();

  try {
    const response = await flw.Misc.verify_Account({
      account_number: accountNumber,
      account_bank: bankCode,
    });

    if (response?.status !== 'success' || !response?.data?.account_name) {
      throw new AppError('Could not resolve account. Please check the details.', 400);
    }

    return { accountName: response.data.account_name };
  } catch (err: unknown) {
    if (err instanceof AppError) throw err;
    logger.error('Account resolution failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    throw new AppError('Could not resolve bank account. Please verify the details.', 400);
  }
}

export async function getBanks(country: string = 'NG'): Promise<{ code: string; name: string }[]> {
  if (!env.FLW_SECRET_KEY) return [];
  try {
    const safeCountry = encodeURIComponent(country);
    const response = await fetch(`https://api.flutterwave.com/v3/banks/${safeCountry}`, {
      headers: {
        Authorization: `Bearer ${env.FLW_SECRET_KEY}`,
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const data = await parseJsonSafe<{
      status?: string;
      data?: { code: string; name: string }[];
    }>(response);
    if (response.ok && data.status === 'success' && Array.isArray(data.data)) {
      return data.data.map((b) => ({ code: b.code, name: b.name }));
    }
    return [];
  } catch (err: unknown) {
    logger.error('Fetch banks failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

/**
 * Timing-safe verification for Flutterwave v3 `verif-hash` secret header.
 */
export function verifyFlutterwaveVerifHash(headerHash: string | undefined): boolean {
  if (!env.FLW_WEBHOOK_SECRET) {
    logger.warn('FLW_WEBHOOK_SECRET not set — rejecting Flutterwave webhook');
    return false;
  }
  if (!headerHash) return false;
  return timingSafeStringEqual(env.FLW_WEBHOOK_SECRET, headerHash);
}

/**
 * Timing-safe base64 HMAC-SHA256 verification for Flutterwave v4 `flutterwave-signature`.
 */
export function verifyWebhookSignature(payload: string | Buffer, signature: string): boolean {
  if (!env.FLW_WEBHOOK_SECRET) {
    logger.warn('FLW_WEBHOOK_SECRET not set — rejecting Flutterwave webhook');
    return false;
  }
  if (!signature) return false;

  const hashBase64 = crypto
    .createHmac('sha256', env.FLW_WEBHOOK_SECRET)
    .update(payload)
    .digest('base64');

  return timingSafeStringEqual(hashBase64, signature.trim());
}

export async function getExchangeRate(currency: string): Promise<number | null> {
  if (currency === 'USD') return 1;
  if (!env.FLW_SECRET_KEY) return null;
  try {
    const safeCurrency = encodeURIComponent(currency);
    const response = await fetch(
      `https://api.flutterwave.com/v3/rates?amount=1&to=${safeCurrency}&from=USD`,
      {
        headers: {
          Authorization: `Bearer ${env.FLW_SECRET_KEY}`,
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      }
    );
    const data = await parseJsonSafe<{
      status?: string;
      data?: { rate?: number };
    }>(response);
    if (response.ok && data.status === 'success' && typeof data.data?.rate === 'number' && data.data.rate > 0) {
      return data.data.rate;
    }
    return null;
  } catch (err: unknown) {
    logger.error('Fetch exchange rate failed', {
      error: err instanceof Error ? err.message : String(err),
      currency,
    });
    return null;
  }
}
