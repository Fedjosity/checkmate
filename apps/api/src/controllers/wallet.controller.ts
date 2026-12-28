import { Request, Response } from "express";
import { db } from "../config/firebase.config";
import { env } from "../config/env.config";
import { logger } from "../utils/logger";
import { success, error } from "../utils/response";
import { AppError } from "../utils/errors";
import { CROWN_BUNDLES } from "@checkmate/shared-types";
import { getCurrencyForCountry, convertUSDToLocal } from "../services/exchangeRate.service";
import * as walletService from "../services/wallet.service";
import * as flutterwaveService from "../services/flutterwave.service";
import * as diditService from "../services/didit.service";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export const walletController = {
  async getBalance(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user!.uid;
      const doc = await db.collection("users").doc(uid).get();

      if (!doc.exists) {
        res.status(404).json(error("User not found"));
        return;
      }

      const userData = doc.data()!;
      const wallet = userData.wallet ?? {
        availableBalance: 0,
        stakedBalance: 0,
        bonusBalance: 0,
        currency: "USD",
      };

      res.json(success({ wallet }));
    } catch (err: unknown) {
      logger.error("GetBalance error", { error: errorMessage(err) });
      res.status(500).json(error("Failed to fetch wallet balance"));
    }
  },

  async createKycSession(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user!.uid;

      const userDoc = await db.collection("users").doc(uid).get();
      const userData = userDoc.data();

      const now = Date.now();
      const isExpired = userData?.kycSessionExpiresAt ? now > userData.kycSessionExpiresAt : false;

      if (
        userData?.kycSessionUrl &&
        !isExpired &&
        (userData.kycStatus === "resubmitted" ||
          userData.kycStatus === "unverified" ||
          userData.kycStatus === "pending")
      ) {
        res.json(success({ url: userData.kycSessionUrl }));
        return;
      }

      const url = await diditService.createKycSession(uid);

      const expiresAt = now + 7 * 24 * 60 * 60 * 1000;
      await db.collection("users").doc(uid).update({
        kycSessionUrl: url,
        kycSessionExpiresAt: expiresAt,
      });

      res.json(success({ url }));
    } catch (err: unknown) {
      logger.error("Create KYC session error", { error: errorMessage(err) });
      if (err instanceof AppError) {
        res.status(err.statusCode).json(error(err.message));
      } else {
        res.status(500).json(error("Failed to start identity verification"));
      }
    }
  },

  async initiateDeposit(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { bundleId } = req.body;

      if (!bundleId) {
        res.status(400).json(error("Bundle ID is required"));
        return;
      }

      const bundle = CROWN_BUNDLES.find((b) => b.id === bundleId);
      if (!bundle) {
        res.status(400).json(error("Invalid bundle ID"));
        return;
      }

      const crowns = bundle.crowns;
      // Integer-cent fee math (100 Crowns = $1.00 = 100 cents)
      const purchaseFeePercent = env.CROWN_PURCHASE_FEE_PERCENT ?? 2;
      const feeCents = Math.round((crowns * purchaseFeePercent) / 100);
      const totalCents = crowns + feeCents;
      const priceWithFeeUSD = totalCents / 100;
      const selectedBundleId = bundle.id;

      // Get user info for payment
      const userDoc = await db.collection("users").doc(uid).get();
      if (!userDoc.exists) {
        res.status(404).json(error("User not found"));
        return;
      }
      const userData = userDoc.data()!;
      const currency = getCurrencyForCountry(userData.country ?? "Other");

      // Generate unique tx reference
      const txRef = `cm_deposit_${uid}_${Date.now()}`;
      const expectedAmount = Number(convertUSDToLocal(priceWithFeeUSD, currency).toFixed(2));

      // Create pending transaction in Firestore
      await db
        .collection("transactions")
        .doc(txRef)
        .set({
          uid,
          type: "crown_purchase",
          crownsAmount: crowns,
          usdAmount: totalCents,
          currency,
          expectedAmount,
          feePercent: purchaseFeePercent,
          status: "pending",
          provider: "flutterwave",
          providerRef: null,
          description: `${crowns} Crowns purchase`,
          createdAt: new Date().toISOString(),
          completedAt: null,
        });

      // Initiate Flutterwave payment
      const { paymentLink } = await flutterwaveService.initiatePayment({
        uid,
        email: userData.email,
        displayName: userData.displayName,
        bundleId: selectedBundleId,
        crowns,
        priceWithFeeUSD,
        currency,
        txRef,
      });

      res.json(success({ paymentLink, txRef }));
    } catch (err: unknown) {
      logger.error("InitiateDeposit error", { error: errorMessage(err) });
      if (err instanceof AppError) {
        res.status(err.statusCode).json(error(err.message));
        return;
      }
      res.status(500).json(error("Failed to initiate deposit"));
    }
  },

  async initiateWithdrawal(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { crowns } = req.body;

      // Get user and check bank account
      const userDoc = await db.collection("users").doc(uid).get();
      if (!userDoc.exists) {
        res.status(404).json(error("User not found"));
        return;
      }

      const userData = userDoc.data()!;
      const bankAccount = userData.bankAccount;

      if (userData.kycStatus !== 'verified') {
        res.status(403).json(error("Identity verification required before withdrawing"));
        return;
      }

      if (!bankAccount || !bankAccount.accountNumber) {
        res
          .status(400)
          .json(error("Add a bank account in Settings before withdrawing"));
        return;
      }

      const currency = getCurrencyForCountry(userData.country ?? "Other");
      const withdrawalFeePercent = env.WITHDRAWAL_FEE_PERCENT ?? 8;
      // Integer-cent fee math (100 Crowns = $1.00 = 100 cents)
      const feeCents = Math.round((crowns * withdrawalFeePercent) / 100);
      const netCents = crowns - feeCents;
      const grossUsdAmount = crowns / 100;
      const feeUsdAmount = feeCents / 100;
      const netUsdAmount = netCents / 100;
      const reference = `cm_wdl_${uid}_${Date.now()}`;

      // Debit Crowns atomically
      await walletService.debitWallet(uid, crowns, reference, "withdrawal");

      // Initiate Flutterwave transfer for net payout amount
      let transferId = "";
      try {
        const result = await flutterwaveService.initiateTransfer({
          uid,
          bankCode: bankAccount.bankCode,
          accountNumber: bankAccount.accountNumber,
          accountName: bankAccount.accountName,
          amountUSD: netUsdAmount,
          currency,
          reference,
        });
        transferId = result.transferId;
      } catch (transferErr) {
        // If transfer fails, refund the Crowns and mark withdrawal failed
        await walletService.creditWallet(
          uid,
          crowns,
          `refund_${reference}`,
          "refund",
          "Withdrawal transfer failed — Crowns refunded",
        );
        await db
          .collection("transactions")
          .doc(reference)
          .update({
            status: "failed",
            completedAt: new Date().toISOString(),
          })
          .catch((updateErr: unknown) =>
            logger.warn("Failed to mark refunded withdrawal as failed", {
              reference,
              error: errorMessage(updateErr),
            })
          );
        throw transferErr;
      }

      // Update transaction with Flutterwave transfer ID & fee breakdown
      await db.collection("transactions").doc(reference).update({
        providerRef: transferId,
        grossUsdAmount,
        feeUsdAmount,
        netUsdAmount,
        withdrawalFeePercent,
      });

      res.json(
        success({
          reference,
          status: "pending",
          crownsDeducted: crowns,
          grossUsdAmount,
          feeUsdAmount,
          netUsdAmount,
          withdrawalFeePercent,
        }),
      );
    } catch (err: unknown) {
      logger.error("InitiateWithdrawal error", { error: errorMessage(err) });
      if (err instanceof AppError) {
        res.status(err.statusCode).json(error(err.message));
        return;
      }
      res.status(500).json(error("Failed to initiate withdrawal"));
    }
  },

  async getTransactions(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user!.uid;
      const page = Math.max(1, parseInt(String(req.query.page ?? ""), 10) || 1);
      const limit = Math.min(
        50,
        Math.max(1, parseInt(String(req.query.limit ?? ""), 10) || 20),
      );

      const result = await walletService.getTransactions(uid, page, limit);
      res.json(success({ ...result, page, limit }));
    } catch (err: unknown) {
      logger.error("GetTransactions error", { error: errorMessage(err) });
      res.status(500).json(error("Failed to fetch transactions"));
    }
  },

  async saveBankAccount(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { bankCode, bankName, accountNumber } = req.body;

      // Resolve account name via Flutterwave
      const { accountName } = await flutterwaveService.resolveAccount(
        bankCode,
        accountNumber,
      );

      // Save to user document
      const bankAccount = {
        bankCode,
        accountNumber,
        accountName,
        bankName: typeof bankName === "string" && bankName.trim() ? bankName.trim() : bankCode,
      };

      await db.collection("users").doc(uid).update({ bankAccount });

      res.json(success({ bankAccount }));
    } catch (err: unknown) {
      logger.error("SaveBankAccount error", { error: errorMessage(err) });
      if (err instanceof AppError) {
        res.status(err.statusCode).json(error(err.message));
        return;
      }
      res.status(500).json(error("Failed to save bank account"));
    }
  },

  async getBanks(req: Request, res: Response): Promise<void> {
    try {
      const country = String(req.query.country || "NG").slice(0, 8);
      const banks = await flutterwaveService.getBanks(country);
      res.json(success({ banks }));
    } catch (err: unknown) {
      logger.error("GetBanks error", { error: errorMessage(err) });
      res.status(500).json(error("Failed to fetch banks"));
    }
  },

  async getExchangeRate(req: Request, res: Response): Promise<void> {
    try {
      const currency = String(req.query.currency || "NGN").slice(0, 8);
      const rate = await flutterwaveService.getExchangeRate(currency);
      if (rate) {
        res.json(success({ rate }));
      } else {
        res.status(400).json(error("Failed to fetch exchange rate"));
      }
    } catch (err: unknown) {
      logger.error("GetExchangeRate error", { error: errorMessage(err) });
      res.status(500).json(error("Failed to fetch exchange rate"));
    }
  },

  async getBankAccount(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user!.uid;
      const userDoc = await db.collection("users").doc(uid).get();

      if (!userDoc.exists) {
        res.status(404).json(error("User not found"));
        return;
      }

      const bankAccount = userDoc.data()?.bankAccount ?? null;
      res.json(success({ bankAccount }));
    } catch (err: unknown) {
      logger.error("GetBankAccount error", { error: errorMessage(err) });
      res.status(500).json(error("Failed to fetch bank account"));
    }
  },

  async resolveBankAccount(req: Request, res: Response): Promise<void> {
    try {
      const { bankCode, accountNumber } = req.body;

      if (!bankCode || !accountNumber) {
        res.status(400).json(error("Missing bank code or account number"));
        return;
      }

      const { accountName } = await flutterwaveService.resolveAccount(
        bankCode,
        accountNumber
      );

      res.json(success({ accountName }));
    } catch (err: unknown) {
      logger.error("ResolveAccount error", { error: errorMessage(err) });
      if (err instanceof AppError) {
        res.status(err.statusCode).json(error(err.message));
        return;
      }
      res.status(500).json(error("Failed to resolve bank account"));
    }
  },

  async verifyDeposit(req: Request, res: Response): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { transaction_id, tx_ref } = req.body;

      if (!transaction_id || !tx_ref) {
        res.status(400).json(error('Missing transaction ID or reference'));
        return;
      }

      // Check if transaction is already complete
      const txDoc = await db.collection('transactions').doc(tx_ref).get();
      if (!txDoc.exists) {
        res.status(404).json(error('Transaction not found'));
        return;
      }
      const txData = txDoc.data()!;
      if (txData.status === 'complete') {
        res.json(success({ message: 'Already credited' }));
        return;
      }

      if (txData.uid !== uid) {
        res.status(403).json(error('Unauthorized'));
        return;
      }

      if (txData.type !== "crown_purchase") {
        res.status(400).json(error("Invalid transaction type"));
        return;
      }

      // Verify with Flutterwave via shared service
      const verified = await flutterwaveService.verifyFlutterwaveTransaction(transaction_id);
      const expectedAmount =
        typeof txData.expectedAmount === "number"
          ? txData.expectedAmount
          : Number(txData.usdAmount ?? 0) / 100;
      const expectedCurrency = typeof txData.currency === "string" ? txData.currency : undefined;

      if (
        Number.isFinite(expectedAmount) &&
        expectedAmount > 0 &&
        verified.status === "successful" &&
        verified.txRef === tx_ref &&
        verified.amount + 0.01 >= expectedAmount &&
        (expectedCurrency === undefined || verified.currency === expectedCurrency)
      ) {
        const newBalance = await walletService.creditCrownsFromDeposit(uid, tx_ref);
        await db
          .collection("transactions")
          .doc(tx_ref)
          .update({ providerRef: String(verified.id) })
          .catch((updateErr: unknown) =>
            logger.warn("Failed to persist providerRef on verified deposit", {
              tx_ref,
              error: errorMessage(updateErr),
            })
          );
        res.json(success({ message: "Deposit verified and credited", newBalance }));
      } else {
        res.status(400).json(error("Payment verification failed"));
      }
    } catch (err: unknown) {
      logger.error("VerifyDeposit error", { error: errorMessage(err) });
      res.status(500).json(error("Verification failed"));
    }
  }
};
