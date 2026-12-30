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

export interface DiditWebhookVerifyInput {
  rawBody: string | Buffer;
  parsedBody?: unknown;
  signatureV2?: string;
  signatureRaw?: string;
  timestampHeader?: string;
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
 * Recursively sorts object keys and serializes to compact canonical JSON
 * per Didit's X-Signature-V2 specification.
 */
export function canonicalizeDiditPayload(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeDiditPayload(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const parts: string[] = [];
  for (const key of sortedKeys) {
    const val = record[key];
    if (val === undefined) continue;
    parts.push(`${JSON.stringify(key)}:${canonicalizeDiditPayload(val)}`);
  }
  return `{${parts.join(',')}}`;
}

/**
 * Fail-closed, timing-safe HMAC-SHA256 verification for Didit webhooks.
 * Enforces mandatory 5-minute timestamp replay window (rejects missing or stale timestamps).
 * - Prefers X-Signature-V2 (HMAC over recursively key-sorted canonical JSON).
 * - Falls back to X-Signature (HMAC over exact raw body bytes) only when V2 header is absent.
 */
export function verifyDiditWebhookSignature(input: DiditWebhookVerifyInput): boolean {
  const secret = env.DIDIT_WEBHOOK_SECRET || process.env.DIDIT_WEBHOOK_SECRET;
  if (!secret) {
    logger.warn('DIDIT_WEBHOOK_SECRET not set — rejecting Didit webhook');
    return false;
  }

  const { rawBody, parsedBody, signatureV2, signatureRaw, timestampHeader } = input;

  if (!timestampHeader || (!signatureV2 && !signatureRaw)) {
    logger.warn('Rejected Didit webhook missing signature or timestamp header');
    return false;
  }

  const parsedTs = Number(timestampHeader);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(parsedTs) || Math.abs(nowSec - parsedTs) > MAX_WEBHOOK_AGE_SECONDS) {
    logger.warn('Rejected Didit webhook due to stale or invalid timestamp');
    return false;
  }

  if (signatureV2) {
    try {
      const payloadObj =
        parsedBody !== undefined
          ? parsedBody
          : JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody);

      // If Didit includes a signed `created_at` epoch inside the JSON body, bind freshness to it too
      if (
        payloadObj &&
        typeof payloadObj === 'object' &&
        'created_at' in (payloadObj as Record<string, unknown>)
      ) {
        const createdAt = Number((payloadObj as Record<string, unknown>).created_at);
        if (Number.isFinite(createdAt) && Math.abs(nowSec - createdAt) > MAX_WEBHOOK_AGE_SECONDS) {
          logger.warn('Rejected Didit webhook due to stale signed created_at timestamp');
          return false;
        }
      }

      const canonical = canonicalizeDiditPayload(payloadObj);
      const expectedV2 = crypto
        .createHmac('sha256', secret)
        .update(canonical, 'utf8')
        .digest('hex');
      return timingSafeHexEqual(expectedV2, signatureV2);
    } catch {
      logger.warn('Rejected Didit webhook: failed to canonicalize JSON payload');
      return false;
    }
  }

  // Raw-body fallback (X-Signature v1)
  const expectedRaw = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  return timingSafeHexEqual(expectedRaw, signatureRaw!);
}
