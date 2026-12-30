import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware";
import {
  walletMutationLimiter,
  walletLookupLimiter,
} from "../middleware/rateLimit.middleware";
import { validateRequest } from "../middleware/validate.middleware";
import { walletController } from "../controllers/wallet.controller";
import {
  depositSchema,
  withdrawSchema,
  bankAccountSchema,
} from "../schemas/wallet.schema";

const router = Router();

// GET /v1/wallet/balance
router.get("/balance", requireAuth, walletController.getBalance);

// POST /v1/wallet/deposit
router.post(
  "/deposit",
  requireAuth,
  walletMutationLimiter,
  validateRequest(depositSchema),
  walletController.initiateDeposit,
);

// POST /v1/wallet/withdraw
router.post(
  "/withdraw",
  requireAuth,
  walletMutationLimiter,
  validateRequest(withdrawSchema),
  walletController.initiateWithdrawal,
);

// GET /v1/wallet/transactions
router.get("/transactions", requireAuth, walletController.getTransactions);

// Bank account management & KYC
router.get("/banks", requireAuth, walletController.getBanks);
router.post(
  "/resolve-account",
  requireAuth,
  walletLookupLimiter,
  validateRequest(bankAccountSchema),
  walletController.resolveBankAccount,
);
router.get("/bank-account", requireAuth, walletController.getBankAccount);
router.get("/exchange-rate", requireAuth, walletController.getExchangeRate);
router.post(
  "/kyc-session",
  requireAuth,
  walletMutationLimiter,
  walletController.createKycSession,
);
router.post(
  "/bank-account",
  requireAuth,
  walletMutationLimiter,
  validateRequest(bankAccountSchema),
  walletController.saveBankAccount,
);

export default router;
