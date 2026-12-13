import * as CONSTANTS from './constants';
import * as schema from '@db/schema';

import { admin } from 'better-auth/plugins';
import {
  sendChangeEmailConfirmation,
  retryPendingWelcomeEmail,
  sendVerificationEmail,
  sendWelcomeEmailAfterVerification
} from './auth/email-verification';

import { betterAuth } from 'better-auth/minimal';
import { emailPasswordSignInGuard, googleSignInGuard } from './auth/hooks/sign-in-method-guard';
import { createProfileHook } from './auth/hooks/create-profile';
import { getSsoProviderIdFromContext } from './auth/hooks/sso-provisioning';
import { customSession } from 'better-auth/plugins/custom-session';
import { db } from '@db/drizzle';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { config as emailAndPassword } from './auth/email-password';
import { getUserOrgRolesMap } from './queries/organization/organization';
import { loginLink } from './auth/plugins/login-link';
import { oAuthProxy } from 'better-auth/plugins/oauth-proxy';
import { resolveTrustedBrowserOrigin, resolveTrustedCallbackOrigin } from './utils';
import { sso } from '@better-auth/sso';
import { syncUserWithProfile } from './auth/hooks/sync-user';
import { tokenExchange } from './auth/plugins/token-exchange';
import { buildOAuthPlugins } from './auth/oauth/oauth-plugins';
import { trackLoginHook } from './auth/hooks/track-login';
import { ensureProfileForAuthUser, syncProfileEmailVerificationFromAuthUser } from './queries/auth/profile';

export { mintLoginLinkToken } from './auth/login-link';
export { getInviteBindingHandler, setInviteBindingHandler } from './auth/invite-binding-handler';
export type { TInviteBindingHandler, TInviteBindingParams, TInviteBindingResult } from './auth/invite-binding-handler';
export { ensureOrgMembership } from './auth/hooks/sso-provisioning';
export {
  setInviteEnrollmentHandler,
  getInviteEnrollmentHandler,
  type InviteEnrollmentHandler,
  type TInviteEnrollmentParams,
  type TInviteEnrollmentResult
} from './auth/invite-handler';

/**
 * Cloud (multi-tenant) only. Routes OAuth/SSO callbacks to the canonical
 * production URL while completing the flow on whichever tenant host the
 * user signed in from (<org>.myclassroomio.com or a BYOD domain).
 *
 * Self-hosted instances proxy browser auth through the dashboard origin, so
 * the OAuth proxy plugin is only needed for cloud tenant/BYOD domains.
 */
function buildOAuthProxyPlugin() {
  if (process.env.PUBLIC_IS_SELFHOSTED === 'true') {
    return [];
  }
  return [oAuthProxy({ productionURL: CONSTANTS.BASE_URL })];
}

const authInstance = betterAuth({
  baseURL: CONSTANTS.BASE_URL,
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema
    // debugLogs: true
  }),
  emailAndPassword: emailAndPassword,
  user: {
    changeEmail: {
      enabled: true,
      sendChangeEmailConfirmation
    }
  },
  emailVerification: {
    enabled: true,
    sendVerificationEmail,
    afterEmailVerification: sendWelcomeEmailAfterVerification
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      accessType: 'offline',
      prompt: 'select_account consent'
    }
  },
  trustedOrigins: async (request) => {
    const origins = [...CONSTANTS.TRUSTED_ORIGINS];
    const originHeader = request?.headers.get('origin');
    const callbackUrl = request ? new URL(request.url).searchParams.get('callbackURL') : null;
    const resolvedOrigins = [
      resolveTrustedBrowserOrigin(originHeader, CONSTANTS.TRUSTED_ORIGINS),
      await resolveTrustedCallbackOrigin(callbackUrl, CONSTANTS.TRUSTED_ORIGINS)
    ];

    for (const resolved of resolvedOrigins) {
      if (resolved && !origins.includes(resolved)) {
        origins.push(resolved);
      }
    }

    return origins;
  },
  advanced: {
    cookiePrefix: 'classroomio',
    // Browser auth is first-party through tenant-router or the dashboard proxy,
    // so cookies should stay host-only on the dashboard/public-site origin.
    crossSubDomainCookies: { enabled: false },
    database: {
      generateId: false
    }
  },
  account: {
    storeAccountCookie: true
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // 1 day (every 1 day the session expiration is updated)
    cookieCache: {
      enabled: true,
      maxAge: 60 * 60 // 1 hour
    }
  },
  hooks: {
    before: emailPasswordSignInGuard,
    after: googleSignInGuard
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user, context) => {
          console.log('[auth] databaseHooks.user.create.after: running', { userId: user.id });
          const ssoProviderId = getSsoProviderIdFromContext(context);
          await createProfileHook(user, ssoProviderId);
        }
      },
      update: {
        after: async (user) => {
          console.log('[auth] databaseHooks.user.update.after: running', { userId: user.id });
          await syncUserWithProfile(user);
        }
      }
    },
    session: {
      create: {
        after: async (session) => {
          await trackLoginHook(session);
          await syncProfileEmailVerificationFromAuthUser(session.userId);
          await retryPendingWelcomeEmail(session.userId);
        }
      },
      update: {
        after: async (session) => {
          await trackLoginHook(session);
          await syncProfileEmailVerificationFromAuthUser(session.userId);
          await retryPendingWelcomeEmail(session.userId);
        }
      }
    }
  },
  plugins: [
    admin(),
    sso({
      // OIDC providers are registered dynamically per organization
      // via the admin API (auth.api.registerSSOProvider)
    }),
    ...buildOAuthProxyPlugin(),
    loginLink(),
    tokenExchange(),
    ...buildOAuthPlugins(),
    // Attaches the user's org memberships ({ [orgId]: roleId }) to the session
    // so org-scoped middlewares can authorize without a per-request DB query.
    customSession(async ({ user, session }) => {
      let orgRoles: Record<string, number> = {};
      try {
        if (user?.id) {
          orgRoles = await getUserOrgRolesMap(user.id);
        }
      } catch (error) {
        console.error('customSession: failed to load orgRoles', error);
      }
      return { user, session, orgRoles };
    })
  ]
});
export const auth = authInstance as unknown as ReturnType<typeof betterAuth>;

/**
 * Returns the account for `email`, creating a passwordless account with an unverified email when none exists.
 * Creating one starts no session and sends no email; the person claims it with a password reset. A missing
 * profile is created for either account.
 */
export async function findOrCreateUserByEmail(email: string): Promise<{ userId: string; created: boolean }> {
  const normalizedEmail = email.trim().toLowerCase();
  const context = await authInstance.$context;
  const existing = await context.internalAdapter.findUserByEmail(normalizedEmail);

  if (existing) {
    await ensureProfileForAuthUser(existing.user);

    return { userId: existing.user.id, created: false };
  }

  try {
    const name = normalizedEmail.split('@')[0] || normalizedEmail;
    const created = await context.internalAdapter.createUser(
      { email: normalizedEmail, name, emailVerified: false },
      { method: 'admin' }
    );
    await ensureProfileForAuthUser(created);

    return { userId: created.id, created: true };
  } catch (error) {
    const concurrent = await context.internalAdapter.findUserByEmail(normalizedEmail);
    if (concurrent) {
      await ensureProfileForAuthUser(concurrent.user);

      return { userId: concurrent.user.id, created: false };
    }

    console.error('findOrCreateUserByEmail error:', error);
    throw new Error('Failed to create the account');
  }
}

export {
  InvalidOAuthTokenError,
  verifyOAuthAccessToken,
  type OAuthAccessTokenClaims,
  type OAuthResourceKind
} from './auth/oauth/verify-access-token';
export { OAUTH_API_SCOPES, OAUTH_SCOPES } from './auth/oauth/oauth-scopes';
export { isTrustedOAuthClient } from './auth/oauth/trusted-clients';
export { MCP_RESOURCE, OAUTH_ISSUER, OAUTH_TRUSTED_CLIENT_IDS, PUBLIC_API_RESOURCE } from './constants';
