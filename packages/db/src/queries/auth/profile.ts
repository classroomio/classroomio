import * as schema from '@db/schema';

import type { TProfile } from '@db/types';
import { db, type DbOrTxClient } from '@db/drizzle';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';

/**
 * True when the auth user has any non-credential account (OAuth/SSO). Those providers verify email.
 */
export async function hasVerifiedEmailProvider(userId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  const accounts = await dbClient
    .select({ providerId: schema.account.providerId })
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), ne(schema.account.providerId, 'credential')))
    .limit(1);

  return accounts.length > 0;
}

async function resolveAuthUserEmailVerified(
  userId: string,
  emailVerified: boolean,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  if (emailVerified) {
    return true;
  }

  return hasVerifiedEmailProvider(userId, dbClient);
}

/**
 * Keeps profile.is_email_verified in sync with auth user + linked OAuth/SSO accounts.
 * Repairs legacy rows where user.email_verified is true but profile.is_email_verified is false,
 * and promotes user.email_verified when profile is already verified (e.g. self-hosted bootstrap).
 * Never demotes profile.is_email_verified.
 */
export async function syncProfileEmailVerificationFromAuthUser(userId: string, dbClient: DbOrTxClient = db) {
  try {
    const [user] = await dbClient.select().from(schema.user).where(eq(schema.user.id, userId)).limit(1);
    if (!user) {
      return null;
    }

    const [profile] = await dbClient.select().from(schema.profile).where(eq(schema.profile.id, userId)).limit(1);
    if (!profile) {
      return null;
    }

    const authSaysVerified = await resolveAuthUserEmailVerified(userId, user.emailVerified, dbClient);
    // Only promote verification — never demote. Profile can be verified via
    // self-hosted first signup, invites, or other flows before user.email_verified catches up.
    const isEmailVerified = profile.isEmailVerified || authSaysVerified;
    const emailChanged = profile.email !== user.email;
    const profileNeedsVerification = isEmailVerified && !profile.isEmailVerified;
    const userNeedsVerification = isEmailVerified && !user.emailVerified;

    if (!emailChanged && !profileNeedsVerification && !userNeedsVerification) {
      return profile;
    }

    if (userNeedsVerification) {
      await dbClient.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, userId));
    }

    const patch: Partial<TProfile> = {
      email: user.email,
      isEmailVerified
    };

    if (profileNeedsVerification) {
      patch.verifiedAt = new Date().toISOString();
    }

    if (!emailChanged && !profileNeedsVerification) {
      return { ...profile, isEmailVerified: true };
    }

    const [updatedProfile] = await dbClient
      .update(schema.profile)
      .set(patch)
      .where(eq(schema.profile.id, userId))
      .returning();

    return updatedProfile ?? { ...profile, isEmailVerified: true };
  } catch (error) {
    console.error('syncProfileEmailVerificationFromAuthUser error:', error);
    throw new Error('Failed to sync profile email verification');
  }
}

export const getProfileById = async (id: string, dbClient: DbOrTxClient = db) => {
  const [profile] = await dbClient.select().from(schema.profile).where(eq(schema.profile.id, id)).limit(1);

  return profile;
};

export async function isPlatformAdmin(userId: string): Promise<boolean> {
  const [user] = await db
    .select({ role: schema.user.role })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);

  return user?.role === 'admin';
}

export async function markWelcomeEmailPending(userId: string) {
  const [updatedProfile] = await db
    .update(schema.profile)
    .set({ welcomeEmailPending: true })
    .where(eq(schema.profile.id, userId))
    .returning({ id: schema.profile.id });

  return updatedProfile ?? null;
}

export async function clearWelcomeEmailPending(userId: string) {
  await db.update(schema.profile).set({ welcomeEmailPending: false }).where(eq(schema.profile.id, userId));
}

export async function markWelcomeEmailSent(userId: string) {
  await db
    .update(schema.profile)
    .set({ welcomeEmailPending: false, welcomeEmailSentAt: new Date().toISOString() })
    .where(eq(schema.profile.id, userId));
}

export const getProfileByEmail = async (email: string) => {
  const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.email, email)).limit(1);

  return profile;
};

export async function getProfilesByEmails(emails: string[], dbClient: DbOrTxClient = db) {
  if (emails.length === 0) return [];

  return dbClient.select().from(schema.profile).where(inArray(schema.profile.email, emails));
}

export async function getProfilesByIds(ids: string[]) {
  if (ids.length === 0) return [];

  return db.select().from(schema.profile).where(inArray(schema.profile.id, ids));
}

export const updateProfile = async (
  id: string,
  data: Partial<Omit<TProfile, 'id' | 'createdAt' | 'updatedAt'>>,
  dbClient: DbOrTxClient = db
) => {
  let setData = { ...data };

  if (data.settings !== undefined) {
    const [existing] = await dbClient
      .select({ settings: schema.profile.settings })
      .from(schema.profile)
      .where(eq(schema.profile.id, id))
      .limit(1);

    const existingSettings = (existing?.settings as Record<string, unknown>) ?? {};
    const newSettings = data.settings as Record<string, unknown>;
    const mergedSettings: Record<string, unknown> = { ...existingSettings };

    for (const key of Object.keys(newSettings ?? {})) {
      const existingVal = existingSettings[key];
      const newVal = newSettings[key];

      if (newVal !== undefined) {
        if (
          existingVal &&
          typeof existingVal === 'object' &&
          !Array.isArray(existingVal) &&
          newVal &&
          typeof newVal === 'object' &&
          !Array.isArray(newVal)
        ) {
          mergedSettings[key] = { ...(existingVal as Record<string, unknown>), ...(newVal as Record<string, unknown>) };
        } else {
          mergedSettings[key] = newVal;
        }
      }
    }

    setData = { ...setData, settings: mergedSettings as TProfile['settings'] };
  }

  const [updatedProfile] = await dbClient
    .update(schema.profile)
    .set(setData)
    .where(eq(schema.profile.id, id))
    .returning();

  return updatedProfile;
};

/** Keeps the auth user's name and image in step with the profile, as the dashboard's `authClient.updateUser` does. */
export const updateAuthUserProfile = async (
  id: string,
  data: { name?: string; image?: string },
  dbClient: DbOrTxClient = db
) => {
  await dbClient.update(schema.user).set(data).where(eq(schema.user.id, id));
};

export const markUserAndProfileEmailVerified = async (userId: string, dbClient: DbOrTxClient = db) => {
  const verifiedAt = new Date().toISOString();

  await dbClient.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, userId));
  await dbClient.update(schema.profile).set({ isEmailVerified: true, verifiedAt }).where(eq(schema.profile.id, userId));
};

/**
 * Sets the profile's full name only while it is blank or still the email-prefix placeholder created at signup.
 * Returns true when the name was written.
 */
export async function setProfileFullnameIfUnset(
  profileId: string,
  fullname: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const updated = await dbClient
      .update(schema.profile)
      .set({ fullname })
      .where(
        and(
          eq(schema.profile.id, profileId),
          sql`(trim(${schema.profile.fullname}) = '' or lower(trim(${schema.profile.fullname})) = lower(split_part(coalesce(${schema.profile.email}, ''), '@', 1)))`
        )
      )
      .returning({ id: schema.profile.id });

    return updated.length > 0;
  } catch (error) {
    console.error('setProfileFullnameIfUnset error:', error);
    throw new Error('Failed to set profile full name');
  }
}

/**
 * Creates the profile of an auth user that has none, the way signup does: the email prefix as full name and a
 * unique username. Leaves an existing profile untouched.
 */
export async function ensureProfileForAuthUser(
  user: { id: string; email: string; emailVerified: boolean },
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    const emailPrefix = user.email.split('@')[0] || 'user';
    const verifiedAt = user.emailVerified ? new Date().toISOString() : undefined;

    await dbClient
      .insert(schema.profile)
      .values({
        id: user.id,
        username: `${emailPrefix}-${user.id}`,
        fullname: emailPrefix,
        email: user.email,
        isEmailVerified: user.emailVerified,
        verifiedAt
      })
      .onConflictDoNothing({ target: schema.profile.id });
  } catch (error) {
    console.error('ensureProfileForAuthUser error:', error);
    throw new Error('Failed to create the account profile');
  }
}
