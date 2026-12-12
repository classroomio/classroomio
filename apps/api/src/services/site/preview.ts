import { createHmac, timingSafeEqual } from 'node:crypto';

import { env } from '@cio/core/config/env';
import { getSitePost } from '@cio/db/queries/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { requireSite, requireSitePage } from './context';

const PREVIEW_TOKEN_PURPOSE = 'site-preview';
export const SITE_PREVIEW_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

type TPreviewTokenPayload = { orgId: string; pageId: string; expiresAt: number };

function sign(encodedPayload: string): Buffer {
  const secret = env.PRIVATE_SERVER_KEY;

  if (!secret) throw new Error('PRIVATE_SERVER_KEY is required to sign site preview tokens');

  const signingKey = createHmac('sha256', secret).update(PREVIEW_TOKEN_PURPOSE).digest();

  return createHmac('sha256', signingKey).update(encodedPayload).digest();
}

export function signSitePreviewToken(payload: TPreviewTokenPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');

  return `${encodedPayload}.${sign(encodedPayload).toString('base64url')}`;
}

/**
 * The org and page a token grants a draft preview of. Throws SITE_PREVIEW_TOKEN_INVALID (401) when the token is
 * malformed, forged, expired or issued for another page.
 */
export function verifySitePreviewToken(token: string, pageId: string, now: number = Date.now()): { orgId: string } {
  const invalid = () => new AppError('Preview link is invalid or expired', ErrorCodes.SITE_PREVIEW_TOKEN_INVALID, 401);
  const [encodedPayload, encodedSignature, ...rest] = token.split('.');

  if (!encodedPayload || !encodedSignature || rest.length > 0) throw invalid();

  const expectedSignature = sign(encodedPayload);
  const givenSignature = Buffer.from(encodedSignature, 'base64url');

  if (givenSignature.length !== expectedSignature.length || !timingSafeEqual(givenSignature, expectedSignature)) {
    throw invalid();
  }

  let payload: TPreviewTokenPayload;

  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw invalid();
  }

  if (payload.pageId !== pageId || typeof payload.orgId !== 'string' || payload.expiresAt <= now) throw invalid();

  return { orgId: payload.orgId };
}

export async function createSitePostPreviewTokenService(orgId: string, postId: string) {
  const site = await requireSite(orgId);
  const post = await getSitePost(site.id, postId);

  if (!post) throw new AppError('Post not found', ErrorCodes.SITE_POST_NOT_FOUND, 404);

  const expiresAt = Date.now() + SITE_PREVIEW_TOKEN_TTL_MS;

  return {
    token: signSitePreviewToken({ orgId, pageId: postId, expiresAt }),
    expiresAt: new Date(expiresAt).toISOString()
  };
}

export async function createSitePreviewTokenService(orgId: string, pageId: string) {
  const site = await requireSite(orgId);

  await requireSitePage(site.id, pageId);

  const expiresAt = Date.now() + SITE_PREVIEW_TOKEN_TTL_MS;

  return { token: signSitePreviewToken({ orgId, pageId, expiresAt }), expiresAt: new Date(expiresAt).toISOString() };
}
