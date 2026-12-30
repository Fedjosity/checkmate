import 'dotenv/config';
import crypto from 'crypto';
import { canonicalizeDiditPayload } from '../src/services/didit.service';

const SECRET = process.env.DIDIT_WEBHOOK_SECRET;
const URL = process.env.API_URL
  ? `${process.env.API_URL.replace(/\/$/, '')}/webhooks/didit`
  : 'http://localhost:4000/webhooks/didit';

const UID = process.argv[2];
const statusToTest = process.argv[3] || 'Approved';

if (!SECRET) {
  console.error('\n❌ DIDIT_WEBHOOK_SECRET is not set in environment (.env)\n');
  process.exit(1);
}

if (!UID) {
  console.error('\n❌ Please provide a Firebase UID as an argument');
  console.error('Usage: pnpm --filter @checkmate/api exec ts-node tests/test-kyc.ts <uid> [status]');
  console.error('Statuses: Approved, Declined, Resubmitted, Pending, Expired, Abandoned\n');
  process.exit(1);
}

const payload = {
  webhook_type: 'status.updated',
  status: statusToTest,
  vendor_data: UID,
  changes: {
    features: {
      current: {
        id_document: statusToTest,
        face_match: statusToTest,
      },
    },
  },
};

const payloadString = JSON.stringify(payload);
const canonicalString = canonicalizeDiditPayload(payload);
const timestamp = String(Math.floor(Date.now() / 1000));

const signatureV2 = crypto
  .createHmac('sha256', SECRET)
  .update(canonicalString, 'utf8')
  .digest('hex');

console.log(`\n🚀 Sending "${statusToTest}" webhook for user ${UID}...`);

fetch(URL, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-signature-v2': signatureV2,
    'x-timestamp': timestamp,
  },
  body: payloadString,
})
  .then(async (res) => {
    console.log(`\n✅ Response Status: ${res.status}`);
    console.log(`📄 Response Body: ${await res.text()}\n`);
  })
  .catch((err) => {
    console.error('\n❌ Error:', err);
  });
