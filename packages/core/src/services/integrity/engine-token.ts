import { createHmac, timingSafeEqual } from 'node:crypto';

const TOKEN_TTL_SECONDS = 24 * 60 * 60;

export type TIntegrityJobTokenPayload = {
  checkId: string;
  organizationId: string;
  runId: string;
  expSeconds: number;
};

function base64UrlEncode(input: Buffer): string {
  return input.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sign(secret: string, message: string): string {
  return base64UrlEncode(createHmac('sha256', secret).update(`integrity:${message}`).digest());
}

/**
 * Mints the credential the integrity engine calls back with. It names one check, its organization and
 * one run, and expires, so the callback never trusts ids from the request body. Returns null when
 * `INTEGRITY_CALLBACK_SECRET` is unset.
 */
export function mintIntegrityJobToken(input: {
  checkId: string;
  organizationId: string;
  runId: string;
}): string | null {
  const secret = process.env.INTEGRITY_CALLBACK_SECRET;
  if (!secret) return null;

  const expSeconds = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const payload = base64UrlEncode(
    Buffer.from(JSON.stringify({ cid: input.checkId, oid: input.organizationId, rid: input.runId, exp: expSeconds }))
  );

  return `${payload}.${sign(secret, payload)}`;
}

export function verifyIntegrityJobToken(token: string): TIntegrityJobTokenPayload | null {
  const secret = process.env.INTEGRITY_CALLBACK_SECRET;
  if (!secret) return null;

  const dot = token.indexOf('.');
  if (dot === -1) return null;

  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const want = Buffer.from(sign(secret, payload));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
    const { cid, oid, rid, exp } = decoded;

    if (typeof cid !== 'string' || typeof oid !== 'string' || typeof rid !== 'string' || typeof exp !== 'number') {
      return null;
    }

    if (exp <= Math.floor(Date.now() / 1000)) return null;

    return { checkId: cid, organizationId: oid, runId: rid, expSeconds: exp };
  } catch {
    return null;
  }
}
