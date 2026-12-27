import crypto from 'crypto';

export function timingSafeStringEqual(expected: string, received: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function timingSafeHexEqual(expectedHex: string, receivedHex: string): boolean {
  return timingSafeStringEqual(
    expectedHex.trim().toLowerCase(),
    receivedHex.trim().toLowerCase()
  );
}
