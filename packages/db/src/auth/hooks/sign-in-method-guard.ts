import { APIError, createAuthMiddleware } from 'better-auth/api';
import { deleteSessionCookie } from 'better-auth/cookies';

import { checkEmailPasswordAllowed, checkGoogleAuthAllowed } from './auth-settings';

const EMAIL_SIGN_IN_PATH = '/sign-in/email';
const SOCIAL_CALLBACK_PREFIX = '/callback/';

/**
 * Rejects email/password sign-in for accounts whose organization disables it.
 */
export const emailPasswordSignInGuard = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== EMAIL_SIGN_IN_PATH) return;

  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string') return;

  const decision = await checkEmailPasswordAllowed(email);
  if (decision.allowed) return;

  throw new APIError('FORBIDDEN', { message: decision.message });
});

/**
 * Revokes the session created by a Google callback when the signed-in account's organization disables Google auth.
 */
export const googleSignInGuard = createAuthMiddleware(async (ctx) => {
  if (!ctx.path.startsWith(SOCIAL_CALLBACK_PREFIX)) return;

  const providerId = ctx.params?.id ?? ctx.path.slice(SOCIAL_CALLBACK_PREFIX.length);
  if (providerId !== 'google') return;

  const newSession = ctx.context.newSession;
  const email = newSession?.user.email;
  if (!newSession || !email) return;

  const decision = await checkGoogleAuthAllowed(email);
  if (decision.allowed) return;

  await ctx.context.internalAdapter.deleteSession(newSession.session.token);
  deleteSessionCookie(ctx);

  throw new APIError('FORBIDDEN', { message: decision.message });
});
