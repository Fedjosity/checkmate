import { Request, Response } from "express";
import { logger } from "../utils/logger";
import { db } from "../config/firebase.config";
import { getIO } from "../socket";
import * as walletService from "../services/wallet.service";
import * as flutterwaveService from "../services/flutterwave.service";
import { env } from "../config/env.config";
import { verifyDiditWebhookSignature } from "../services/didit.service";
import { emailService } from "../services/email/email.service";
import { renderEmailTemplate } from "../utils/templateLoader";

export const webhookController = {
  async handleDidit(req: Request, res: Response): Promise<void> {
    try {
      const signature = req.headers['x-signature-v2'] as string | undefined;
      const timestamp = req.headers['x-timestamp'] as string | undefined;
      const rawPayload = req.rawBody ?? JSON.stringify(req.body);

      if (!verifyDiditWebhookSignature(rawPayload, signature, timestamp)) {
        logger.warn('Rejected Didit webhook: invalid or missing signature/timestamp');
        res.status(401).send('Invalid signature');
        return;
      }

      const payloadObj = req.body;
      const { webhook_type, status, vendor_data, changes } = payloadObj;
      
      // Look for session status updates or user data updates that indicate approval
      if (webhook_type === 'status.updated' || webhook_type === 'user.data.updated') {
        const uid = vendor_data;
        if (!uid) {
          res.status(400).send('No vendor_data (uid) provided');
          return;
        }

        const userDoc = await db.collection('users').doc(uid).get();
        if (!userDoc.exists) {
          res.status(404).send('User not found');
          return;
        }
        const userData = userDoc.data()!;
        const firstName = (userData.displayName || 'Player').split(' ')[0];
        const userEmail = userData.email;

        // Determine if they passed KYC
        let kycStatus = userData.kycStatus || 'pending';
        let emailTemplate = '';
        let emailSubject = '';
        
        if (status === 'Approved' || status === 'Completed' || status === 'ACTIVE') {
          // Sometimes Didit sends 'ACTIVE' for user.data.updated when they are fully approved
          // Let's also check if features are approved
          if (changes?.features?.current) {
            const features = changes.features.current;
            const isApproved = Object.values(features).every(val => val === 'Approved');
            if (isApproved) {
              kycStatus = 'verified';
            }
          } else if (status === 'Approved' || status === 'Completed') {
            kycStatus = 'verified';
          } else {
            kycStatus = 'verified'; // Fallback if just ACTIVE
          }
        } else if (status === 'Declined' || status === 'Failed') {
          kycStatus = 'failed';
        } else if (status === 'Resubmitted') {
          kycStatus = 'resubmitted';
        } else if (status === 'Pending' || status === 'Review' || status === 'ManualReview') {
          // Trigger admin email for manual review
          if (env.ADMIN_EMAIL) {
            await emailService.send({
              to: env.ADMIN_EMAIL,
              toName: 'CheckMate Admin',
              subject: 'Action Required: Manual KYC Review',
              htmlBody: renderEmailTemplate('kycAdminManualReview.html', { uid, displayName: userData.displayName }),
            }).catch(e => logger.error('Failed to send admin email', e));
          }
        } else if (status === 'Expired' || status === 'Abandoned') {
          // Didit tells us the session timed out or was abandoned.
          // Clear the session URL so a fresh one is generated next time they try.
          await db.collection('users').doc(uid).update({
            kycSessionUrl: null
          });
          logger.info(`Didit session ${status} for ${uid} — cleared kycSessionUrl`);
          // We don't change kycStatus here, we just want to reset the session link.
        }

        if (kycStatus !== userData.kycStatus) {
          await db.collection('users').doc(uid).update({
            kycStatus
          });
          logger.info(`Didit KYC status updated for ${uid} to ${kycStatus}`);
          
          // Determine which email to send
          if (kycStatus === 'verified') {
            emailTemplate = 'kycApproved.html';
            emailSubject = 'KYC Verification Approved! 🎉';
          } else if (kycStatus === 'failed') {
            emailTemplate = 'kycDeclined.html';
            emailSubject = 'KYC Verification Declined';
          } else if (kycStatus === 'resubmitted') {
            emailTemplate = 'kycResubmit.html';
            emailSubject = 'Action Required: KYC Verification Issues';
          }
          
          if (emailTemplate) {
            await emailService.send({
              to: userEmail,
              toName: userData.displayName,
              subject: emailSubject,
              htmlBody: renderEmailTemplate(emailTemplate, { firstName }),
            }).catch(e => logger.error('Failed to send KYC email', e));
          }
        }
      }

      res.status(200).send('Webhook received');
    } catch (error: any) {
      logger.error('Didit webhook error', { error: error.message });
      res.status(500).send('Webhook error');
    }
  },

  async handleFlutterwave(req: Request, res: Response): Promise<void> {
    // Timing-safe verification of Flutterwave v3 verif-hash header (fail-closed)
    const signature = req.headers["verif-hash"] as string | undefined;
    if (!flutterwaveService.verifyFlutterwaveVerifHash(signature)) {
      logger.warn("Flutterwave webhook signature mismatch");
      res.status(401).send("Unauthorized");
      return;
    }

    // Always respond 200 immediately
    res.sendStatus(200);

    // Process asynchronously
    try {
      const { event, data } = req.body;

      // V3 Webhook
      if (event === 'charge.completed' && data?.status === 'successful') {
        await handleChargeCompleted({ tx_ref: data.tx_ref, id: data.id, status: data.status });
      } 
      // V2 Webhook (fallback if "Enable v3 webhooks" is unchecked)
      else if (req.body.status === 'successful' && (req.body.txRef || req.body.tx_ref)) {
        await handleChargeCompleted({ tx_ref: req.body.txRef || req.body.tx_ref, id: req.body.id, status: req.body.status });
      } else if (event === "transfer.completed") {
        await handleTransferCompleted(data);
      }
    } catch (err: unknown) {
      logger.error("Webhook processing error", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
};

async function handleChargeCompleted(data: {
  tx_ref?: string;
  id?: string | number;
  status?: string;
}): Promise<void> {
  const txRef = data.tx_ref;
  if (!txRef || !data.id) return;

  const txDoc = await db.collection("transactions").doc(txRef).get();
  if (!txDoc.exists) {
    logger.warn("Webhook: transaction not found", { txRef });
    return;
  }

  const txData = txDoc.data()!;

  // Idempotency & type check — skip if already complete or not a deposit
  if (txData.status === "complete") {
    logger.info("Webhook: duplicate charge event, skipping", { txRef });
    return;
  }
  if (txData.type !== "crown_purchase") {
    logger.warn("Webhook: unexpected transaction type for charge.completed", { txRef, type: txData.type });
    return;
  }

  // Re-verify directly with Flutterwave before crediting Crowns
  const verified = await flutterwaveService.verifyFlutterwaveTransaction(data.id);
  const expectedAmount =
    typeof txData.expectedAmount === "number"
      ? txData.expectedAmount
      : Number(txData.usdAmount ?? 0) / 100;
  const expectedCurrency = typeof txData.currency === "string" ? txData.currency : undefined;

  if (
    !Number.isFinite(expectedAmount) ||
    expectedAmount <= 0 ||
    verified.status !== "successful" ||
    verified.txRef !== txRef ||
    verified.amount + 0.01 < expectedAmount ||
    (expectedCurrency !== undefined && verified.currency !== expectedCurrency)
  ) {
    logger.warn("Webhook: Flutterwave re-verification mismatch — refusing credit", {
      txRef,
      verifiedStatus: verified.status,
      verifiedTxRef: verified.txRef,
      verifiedAmount: verified.amount,
      expectedAmount,
      verifiedCurrency: verified.currency,
      expectedCurrency,
    });
    return;
  }

  const uid = txData.uid;
  const crowns = txData.crownsAmount;

  // Credit the Crowns atomically
  const newBalance = await walletService.creditCrownsFromDeposit(uid, txRef);

  // Update provider ref
  await db
    .collection("transactions")
    .doc(txRef)
    .update({
      providerRef: String(verified.id),
    });

  // Emit socket event
  try {
    const io = getIO();
    io.to(uid).emit("wallet:crowns_update", {
      availableBalance: newBalance,
      transaction: { type: "crown_purchase", crowns },
    });
  } catch {
    // Socket may not be initialized in test
  }

  logger.info("Deposit credited via webhook", { uid, crowns, txRef });
}

async function handleTransferCompleted(data: any): Promise<void> {
  const reference = data.reference;
  if (!reference) return;

  const txDoc = await db.collection("transactions").doc(reference).get();
  if (!txDoc.exists) {
    logger.warn("Webhook: withdrawal transaction not found", { reference });
    return;
  }

  const txData = txDoc.data()!;
  if (txData.status === "complete" || txData.status === "failed") {
    logger.info("Webhook: duplicate transfer event, skipping", { reference, status: txData.status });
    return;
  }
  const uid = txData.uid;

  if (data.status === "SUCCESSFUL") {
    await db.collection("transactions").doc(reference).update({
      status: "complete",
      completedAt: new Date().toISOString(),
    });

    try {
      const io = getIO();
      const userDoc = await db.collection("users").doc(uid).get();
      const balance = userDoc.data()?.wallet?.availableBalance ?? 0;
      io.to(uid).emit("wallet:crowns_update", {
        availableBalance: balance,
        transaction: { type: "withdrawal", status: "complete" },
      });
    } catch {
      // Socket may not be initialized
    }

    logger.info("Withdrawal completed", { uid, reference });
  } else if (data.status === "FAILED") {
    const crowns = Math.abs(txData.crownsAmount);

    // Refund the Crowns
    const newBalance = await walletService.creditWallet(
      uid,
      crowns,
      `refund_${reference}`,
      "refund",
      "Withdrawal failed — Crowns refunded",
    );

    await db.collection("transactions").doc(reference).update({
      status: "failed",
      completedAt: new Date().toISOString(),
    });

    try {
      const io = getIO();
      io.to(uid).emit("wallet:crowns_update", {
        availableBalance: newBalance,
        transaction: { type: "refund", crowns },
      });
    } catch {
      // Socket may not be initialized
    }

    logger.error("Withdrawal failed, Crowns refunded", {
      uid,
      crowns,
      reference,
    });
  }
}
