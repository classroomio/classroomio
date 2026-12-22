import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { env } from '../../config/env';

const TOKEN_PURPOSE = 'kb-source-token';
const STATE_PURPOSE = 'kb-source-oauth-state';
const VERSION = 'v1';
const STATE_TTL_MS = 10 * 60 * 1000;

function deriveKey(purpose: string): Buffer {
  const serverKey = env.PRIVATE_SERVER_KEY;
  if (!serverKey) {
    throw new Error('PRIVATE_SERVER_KEY is required to connect knowledge base sources');
  }

  return createHash('sha256').update(`${purpose}:${serverKey}`).digest();
}

/**
 * Encrypts a provider token with AES-256-GCM keyed from PRIVATE_SERVER_KEY.
 */
export function encryptKbSourceToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(TOKEN_PURPOSE), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

/**
 * Reverses {@link encryptKbSourceToken}. Throws on a malformed or tampered value.
 */
export function decryptKbSourceToken(encoded: string): string {
  const [version, iv, tag, ciphertext] = encoded.split('.');
  if (version !== VERSION || !iv || !tag || !ciphertext) {
    throw new Error('Unsupported knowledge base source token format');
  }

  const decipher = createDecipheriv('aes-256-gcm', deriveKey(TOKEN_PURPOSE), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));

  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}

export interface KbSourceOAuthState {
  organizationId: string;
  profileId: string;
  provider: string;
  nonce: string;
  expiresAt: number;
}

function signStatePayload(payload: string): string {
  return createHmac('sha256', deriveKey(STATE_PURPOSE)).update(payload).digest('base64url');
}

/**
 * Builds the OAuth `state` for a connection: who started it, for which org and provider, valid for 10 minutes.
 */
export function createKbSourceOAuthState(input: { organizationId: string; profileId: string; provider: string }) {
  const state: KbSourceOAuthState = {
    ...input,
    nonce: randomBytes(12).toString('base64url'),
    expiresAt: Date.now() + STATE_TTL_MS
  };
  const payload = Buffer.from(JSON.stringify(state)).toString('base64url');

  return `${payload}.${signStatePayload(payload)}`;
}

/**
 * Verifies an OAuth `state` and returns its contents, or null when it is forged, malformed or expired.
 */
export function readKbSourceOAuthState(value: string): KbSourceOAuthState | null {
  const [payload, signature] = value.split('.');
  if (!payload || !signature) return null;

  const expected = Buffer.from(signStatePayload(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;

  try {
    const state = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as KbSourceOAuthState;
    if (typeof state.expiresAt !== 'number' || state.expiresAt < Date.now()) return null;

    return state;
  } catch {
    return null;
  }
}

/**
 * Stable fingerprint of converted page content, used to skip writes when nothing visible changed.
 */
export function hashKbSourceContent(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
