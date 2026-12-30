import assert from 'assert';
import crypto from 'crypto';

// Set a deterministic test secret before importing didit.service
process.env.DIDIT_WEBHOOK_SECRET = 'test_didit_webhook_secret_12345';

import {
  canonicalizeDiditPayload,
  verifyDiditWebhookSignature,
} from '../src/services/didit.service';
import { renderEmailTemplate } from '../src/utils/templateLoader';

const SECRET = process.env.DIDIT_WEBHOOK_SECRET!;
const nowSec = Math.floor(Date.now() / 1000);

function sign(data: string | Buffer): string {
  return crypto.createHmac('sha256', SECRET).update(data).digest('hex');
}

// 1. Canonical JSON X-Signature-V2 passes even when wire JSON has unsorted keys + whitespace
{
  const wirePayload = `{
    "webhook_type": "status.updated",
    "status": "Declined",
    "vendor_data": "uid_123",
    "changes": { "features": { "current": { "z_check": "Declined", "a_check": "Approved" } } }
  }`;
  const parsed = JSON.parse(wirePayload);
  const canonical = canonicalizeDiditPayload(parsed);
  assert.strictEqual(
    canonical,
    '{"changes":{"features":{"current":{"a_check":"Approved","z_check":"Declined"}}},"status":"Declined","vendor_data":"uid_123","webhook_type":"status.updated"}'
  );

  const sigV2 = sign(canonical);
  assert.strictEqual(
    verifyDiditWebhookSignature({
      rawBody: wirePayload,
      parsedBody: parsed,
      signatureV2: sigV2,
      timestampHeader: String(nowSec),
    }),
    true,
    'Expected valid X-Signature-V2 to pass'
  );
}

// 2. Tampered payload fails X-Signature-V2
{
  const parsed = { status: 'Approved', vendor_data: 'uid_123', webhook_type: 'status.updated' };
  const sigForDeclined = sign(
    canonicalizeDiditPayload({ ...parsed, status: 'Declined' })
  );
  assert.strictEqual(
    verifyDiditWebhookSignature({
      rawBody: JSON.stringify(parsed),
      parsedBody: parsed,
      signatureV2: sigForDeclined,
      timestampHeader: String(nowSec),
    }),
    false,
    'Expected tampered payload to be rejected'
  );
}

// 3. Stale timestamp (> 300s) is rejected
{
  const parsed = { status: 'Declined', vendor_data: 'uid_123', webhook_type: 'status.updated' };
  const sigV2 = sign(canonicalizeDiditPayload(parsed));
  assert.strictEqual(
    verifyDiditWebhookSignature({
      rawBody: JSON.stringify(parsed),
      parsedBody: parsed,
      signatureV2: sigV2,
      timestampHeader: String(nowSec - 305),
    }),
    false,
    'Expected stale timestamp to be rejected'
  );
}

// 4. Raw-body fallback (X-Signature v1) works when X-Signature-V2 is absent
{
  const rawBody = '{"webhook_type":"status.updated","status":"Declined"}';
  const sigRaw = sign(rawBody);
  assert.strictEqual(
    verifyDiditWebhookSignature({
      rawBody,
      signatureRaw: sigRaw,
      timestampHeader: String(nowSec),
    }),
    true,
    'Expected valid X-Signature raw fallback to pass'
  );
}

// 5. Missing timestamp, future timestamp, and invalid V2 (even with valid V1) are rejected
{
  const rawBody = '{"status":"Declined","vendor_data":"uid_123","webhook_type":"status.updated"}';
  const parsed = JSON.parse(rawBody);
  const sigV2 = sign(canonicalizeDiditPayload(parsed));
  const sigRaw = sign(rawBody);

  assert.strictEqual(
    verifyDiditWebhookSignature({ rawBody, parsedBody: parsed, signatureV2: sigV2 }),
    false,
    'Expected missing timestampHeader to be rejected'
  );
  assert.strictEqual(
    verifyDiditWebhookSignature({
      rawBody,
      parsedBody: parsed,
      signatureV2: sigV2,
      timestampHeader: String(nowSec + 305),
    }),
    false,
    'Expected future timestamp (> 300s) to be rejected'
  );
  assert.strictEqual(
    verifyDiditWebhookSignature({
      rawBody,
      parsedBody: parsed,
      signatureV2: '0000000000000000000000000000000000000000000000000000000000000000',
      signatureRaw: sigRaw,
      timestampHeader: String(nowSec),
    }),
    false,
    'Expected invalid X-Signature-V2 NOT to fall back to X-Signature'
  );
}

// 6. Email templates render and escape HTML safely
{
  const kycDeclined = renderEmailTemplate('kycDeclined.html', {
    firstName: '<script>alert(1)</script>',
  });
  assert(kycDeclined.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'kycDeclined must escape HTML');
  assert(!kycDeclined.includes('<script>alert(1)</script>'), 'kycDeclined must not contain raw script');

  const withdrawalFailed = renderEmailTemplate('withdrawalFailed.html', {
    firstName: '<b>Tunde</b>',
    crowns: '1,000',
    reference: 'cm_wd_<123>',
  });
  assert(withdrawalFailed.includes('&lt;b&gt;Tunde&lt;/b&gt;'), 'withdrawalFailed must escape firstName');
  assert(withdrawalFailed.includes('1,000'), 'withdrawalFailed must include crowns');
  assert(withdrawalFailed.includes('cm_wd_&lt;123&gt;'), 'withdrawalFailed must escape reference');
}

console.log('✅ All Didit webhook & rejection email template tests passed!');
