import { db } from '@db/drizzle';
import * as schema from '@db/schema';
import { and, eq, sql } from 'drizzle-orm';

type AuthMethod = 'emailPassword' | 'google';

export type TAuthMethodDecision = { allowed: boolean; message?: string };

const AUTH_METHOD_FLAG = {
  emailPassword: schema.organization.disableEmailPassword,
  google: schema.organization.disableGoogleAuth
} as const;

const AUTH_METHOD_MESSAGE: Record<AuthMethod, string> = {
  emailPassword: 'Email/password login is disabled. Please use SSO or contact your administrator.',
  google: 'Google authentication is disabled. Please use email/password or SSO.'
};

async function isAuthMethodDisabledForEmail(email: string, method: AuthMethod): Promise<boolean> {
  const emailLower = email.trim().toLowerCase();
  if (!emailLower.includes('@')) return false;

  const flag = AUTH_METHOD_FLAG[method];

  const [disablingMembership] = await db
    .select({ id: schema.organization.id })
    .from(schema.organizationmember)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.organizationmember.organizationId))
    .innerJoin(schema.profile, eq(schema.profile.id, schema.organizationmember.profileId))
    .where(
      and(
        sql`LOWER(${schema.profile.email}) = ${emailLower}`,
        eq(schema.organizationmember.status, 'ACTIVE'),
        eq(flag, true)
      )
    )
    .limit(1);

  return Boolean(disablingMembership);
}

async function checkAuthMethodAllowed(email: string, method: AuthMethod): Promise<TAuthMethodDecision> {
  const disabled = await isAuthMethodDisabledForEmail(email, method);
  if (!disabled) return { allowed: true };

  return { allowed: false, message: AUTH_METHOD_MESSAGE[method] };
}

/**
 * Resolves whether email/password sign-in is allowed for an account.
 * Denied when any org the account is an active member of disables it.
 * Throws when the lookup fails so callers can fail closed.
 */
export function checkEmailPasswordAllowed(email: string): Promise<TAuthMethodDecision> {
  return checkAuthMethodAllowed(email, 'emailPassword');
}

/**
 * Resolves whether Google sign-in is allowed for an account, with the same org matching as checkEmailPasswordAllowed.
 */
export function checkGoogleAuthAllowed(email: string): Promise<TAuthMethodDecision> {
  return checkAuthMethodAllowed(email, 'google');
}
