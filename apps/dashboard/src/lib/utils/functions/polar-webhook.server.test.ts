import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { readMetadataText, verifyPolarWebhook } from './polar-webhook.server';

const body = JSON.stringify({ type: 'order.paid', data: { id: 'order_1' } });
const messageId = 'msg_1';

function signedHeaders(key: Buffer) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', key).update(`${messageId}.${timestamp}.${body}`).digest('base64');

  return {
    'webhook-id': messageId,
    'webhook-timestamp': timestamp,
    'webhook-signature': `v1,${signature}`
  };
}

describe('verifyPolarWebhook', () => {
  const rawKey = Buffer.from('0123456789abcdef0123456789abcdef');
  const standardSecret = `whsec_${rawKey.toString('base64')}`;
  const legacySecret = 'polar_whs_legacy_secret_value';

  it('verifies a delivery signed with a Standard Webhooks secret', () => {
    const payload = verifyPolarWebhook(body, signedHeaders(rawKey), standardSecret);

    expect(payload?.type).toBe('order.paid');
  });

  it('verifies a delivery signed with a legacy secret', () => {
    const payload = verifyPolarWebhook(body, signedHeaders(Buffer.from(legacySecret, 'utf-8')), legacySecret);

    expect(payload?.type).toBe('order.paid');
  });

  it('verifies a whsec_ secret that signs with the full string as the key', () => {
    const payload = verifyPolarWebhook(body, signedHeaders(Buffer.from(standardSecret, 'utf-8')), standardSecret);

    expect(payload?.type).toBe('order.paid');
  });

  it('falls back to the legacy key when a whsec_ secret is not valid base64', () => {
    const nonBase64Secret = 'whsec_legacy_secret-with.symbols';
    const payload = verifyPolarWebhook(body, signedHeaders(Buffer.from(nonBase64Secret, 'utf-8')), nonBase64Secret);

    expect(payload?.type).toBe('order.paid');
  });

  it('returns null when the signature does not match', () => {
    const headers = signedHeaders(Buffer.from('another-key-entirely'));

    expect(verifyPolarWebhook(body, headers, standardSecret)).toBeNull();
    expect(verifyPolarWebhook(body, headers, legacySecret)).toBeNull();
  });
});

describe('readMetadataText', () => {
  it('trims strings', () => {
    expect(readMetadataText('  2519 ')).toBe('2519');
  });

  it('reads a numeric value stored as a number', () => {
    expect(readMetadataText(2519)).toBe('2519');
  });

  it('reads missing and unsupported values as empty text', () => {
    expect(readMetadataText(undefined)).toBe('');
    expect(readMetadataText(null)).toBe('');
    expect(readMetadataText(Number.NaN)).toBe('');
    expect(readMetadataText({})).toBe('');
  });
});
