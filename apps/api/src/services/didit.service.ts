import crypto from 'crypto';
import { env } from '../config/env.config';
import { logger } from '../utils/logger';
import { AppError } from '../utils/errors';
import { timingSafeHexEqual } from '../utils/crypto';

const DIDIT_BASE_URL = 'https://verification.didit.me';
const MAX_WEBHOOK_AGE_SECONDS = 300; // 5-minute replay window
const FETCH_TIMEOUT_MS = 15_000;

interface DiditSessionResponse {
  session_url?: string;
  url?: string;
  message?: string;
}

export async function createKycSession(uid: string): Promise<string> {
  if (!env.DIDIT_API_KEY || !env.DIDIT_WORKFLOW_ID) {
    logger.warn('Didit API credentials not configured');
    throw new AppError('KYC service unavailable', 503);
  }

  try {
    const response = await fetch(`${DIDIT_BASE_URL}/v3/session/`, {
      method: 'POST',
      headers: {
        'x-api-key': env.DIDIT_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        workflow_id: env.DIDIT_WORKFLOW_ID,
        vendor_data: uid,
        callback: `${env.WEB_URL}/wallet?kyc=complete`,
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    const text = await response.text();
    let data: DiditSessionResponse = {};
    try {
      data = JSON.parse(text) as DiditSessionResponse;
    } catch {
      throw new Error(`Didit returned non-JSON response (${response.status})`);
    }

    if (!response.ok) {
      logger.error('Didit session API returned error status', {
        status: response.status,
        message: data.message || 'Unknown error',
        uid,
      });
      throw new Error(data.message || 'Failed to create KYC session');
    }

    const sessionUrl = data.session_url || data.url;
    if (!sessionUrl) {
      throw new Error('Didit response missing session URL');
    }
    return sessionUrl;
  } catch (err: unknown) {
    logger.error('Didit session creation failed', {
      error: err instanceof Error ? err.message : String(err),
      uid,
    });
    throw new AppError('Failed to initialize KYC process', 502);
  }
}

/**
 * Fail-closed, timing-safe HMAC-SHA256 verification for Didit webhooks.
 * Enforces mandatory 5-minute timestamp replay window (rejects missing or stale timestamps).
 */
export function verifyDiditWebhookSignature(
  payload: string | Buffer,
  signature: string | undefined,
  timestampHeader: string | undefined
): boolean {
  if (!env.DIDIT_WEBHOOK_SECRET) {
    logger.warn('DIDIT_WEBHOOK_SECRET not set — rejecting Didit webhook');
    return false;
  }

  if (!signature || !timestampHeader) {
    logger.warn('Rejected Didit webhook missing signature or timestamp header');
    return false;
  }

  const parsedTs = Number(timestampHeader);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(parsedTs) || Math.abs(nowSec - parsedTs) > MAX_WEBHOOK_AGE_SECONDS) {
    logger.warn('Rejected Didit webhook due to stale or invalid timestamp');
    return false;
  }

  const hash = crypto
    .createHmac('sha256', env.DIDIT_WEBHOOK_SECRET)
    .update(payload)
    .digest('hex');

  return timingSafeHexEqual(hash, signature);
}
