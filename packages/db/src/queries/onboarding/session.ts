import * as schema from '@db/schema';

import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import type { TNewOnboardingSession, TOnboardingSession } from '@db/types';
import type { TOnboardingPhase } from '@cio/utils/constants/onboarding';
import { normalizeWebsiteUrl, type TOnboardingTourUpdate } from '@cio/utils/validation/onboarding';

export async function getOnboardingSession(
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TOnboardingSession | null> {
  try {
    const [session] = await dbClient
      .select()
      .from(schema.onboardingSession)
      .where(eq(schema.onboardingSession.profileId, profileId))
      .limit(1);

    return session ?? null;
  } catch (error) {
    console.error('getOnboardingSession error:', error);
    throw new Error('Failed to fetch onboarding session');
  }
}

/**
 * Reads the session with its row locked, so a save merges against the row it updates instead of a stale read: two
 * business answers saved at once cannot drop each other's fields.
 */
export async function getOnboardingSessionForUpdate(
  profileId: string,
  dbClient: DbOrTxClient
): Promise<TOnboardingSession | null> {
  try {
    const [session] = await dbClient
      .select()
      .from(schema.onboardingSession)
      .where(eq(schema.onboardingSession.profileId, profileId))
      .for('update')
      .limit(1);

    return session ?? null;
  } catch (error) {
    console.error('getOnboardingSessionForUpdate error:', error);
    throw new Error('Failed to fetch onboarding session');
  }
}

export async function createOnboardingSession(
  values: TNewOnboardingSession,
  dbClient: DbOrTxClient = db
): Promise<TOnboardingSession> {
  try {
    await dbClient.insert(schema.onboardingSession).values(values).onConflictDoNothing();

    const session = await getOnboardingSession(values.profileId, dbClient);
    if (!session) throw new Error('Failed to create onboarding session');

    return session;
  } catch (error) {
    console.error('createOnboardingSession error:', error);
    throw new Error('Failed to create onboarding session');
  }
}

export async function updateOnboardingSession(
  profileId: string,
  patch: Partial<Omit<TNewOnboardingSession, 'profileId' | 'createdAt'>>,
  dbClient: DbOrTxClient = db
): Promise<TOnboardingSession | null> {
  try {
    const [session] = await dbClient
      .update(schema.onboardingSession)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(eq(schema.onboardingSession.profileId, profileId))
      .returning();

    return session ?? null;
  } catch (error) {
    console.error('updateOnboardingSession error:', error);
    throw new Error('Failed to update onboarding session');
  }
}

/**
 * Records tour progress in one statement, so updates sent at once never drop each other's step: sets `status` when
 * given, otherwise keeps the stored one (or `pending`), and appends `completedStepId` once. Returns the stored tour,
 * or null when the profile has no session.
 */
export async function recordOnboardingTourProgress(
  profileId: string,
  update: TOnboardingTourUpdate,
  dbClient: DbOrTxClient = db
): Promise<TOnboardingSession['tour'] | null> {
  try {
    const { tour } = schema.onboardingSession;
    const status = update.status ?? null;
    const step = update.completedStepId ?? null;
    const steps = sql`coalesce(${tour} -> 'completedStepIds', '[]'::jsonb)`;
    const [session] = await dbClient
      .update(schema.onboardingSession)
      .set({
        tour: sql`jsonb_build_object(
          'status', coalesce(${status}::text, ${tour} ->> 'status', 'pending'),
          'completedStepIds', case
            when ${step}::text is null or ${steps} @> jsonb_build_array(${step}::text) then ${steps}
            else ${steps} || jsonb_build_array(${step}::text)
          end
        )`,
        updatedAt: new Date().toISOString()
      })
      .where(eq(schema.onboardingSession.profileId, profileId))
      .returning({ tour });

    return session?.tour ?? null;
  } catch (error) {
    console.error('recordOnboardingTourProgress error:', error);
    throw new Error('Failed to record onboarding tour progress');
  }
}

/**
 * Moves the session to `to` only while it is in one of the `from` phases. Returns null when it is elsewhere,
 * so a stale or repeated request never moves a session backwards.
 */
export async function advanceOnboardingPhase(
  profileId: string,
  from: readonly TOnboardingPhase[],
  to: TOnboardingPhase,
  dbClient: DbOrTxClient = db
): Promise<TOnboardingSession | null> {
  try {
    const [session] = await dbClient
      .update(schema.onboardingSession)
      .set({ phase: to, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.onboardingSession.profileId, profileId), inArray(schema.onboardingSession.phase, [...from])))
      .returning();

    return session ?? null;
  } catch (error) {
    console.error('advanceOnboardingPhase error:', error);
    throw new Error('Failed to advance onboarding phase');
  }
}

/**
 * Finishes the session only while it is still on the last step, so two completions at once cannot erase a tour step
 * recorded in between: the loser sees no row and returns the current state instead. Returns null when the session is
 * no longer on `customise`.
 */
export async function completeOnboardingSession(
  profileId: string,
  patch: Partial<Omit<TNewOnboardingSession, 'profileId' | 'createdAt'>>,
  dbClient: DbOrTxClient = db
): Promise<TOnboardingSession | null> {
  try {
    const [session] = await dbClient
      .update(schema.onboardingSession)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.onboardingSession.profileId, profileId), eq(schema.onboardingSession.phase, 'customise')))
      .returning();

    return session ?? null;
  } catch (error) {
    console.error('completeOnboardingSession error:', error);
    throw new Error('Failed to complete onboarding session');
  }
}

/**
 * Links the session to its organization only when it has none yet. Returns null when another request already
 * linked one, so the caller can roll back the organization it just created.
 */
export async function claimOnboardingOrganization(
  profileId: string,
  organizationId: string,
  dbClient: DbOrTxClient = db
): Promise<TOnboardingSession | null> {
  try {
    const [session] = await dbClient
      .update(schema.onboardingSession)
      .set({ organizationId, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.onboardingSession.profileId, profileId), isNull(schema.onboardingSession.organizationId)))
      .returning();

    return session ?? null;
  } catch (error) {
    console.error('claimOnboardingOrganization error:', error);
    throw new Error('Failed to link onboarding organization');
  }
}

/**
 * Merges a website's detected brand into the session that still points at it, holding the session's row lock while it
 * checks the stored URL, the context mode and, when given, the phase. A refresh for an earlier website then writes
 * nothing once the person switched, and a merged field never lands against a brand read earlier. Returns null when the
 * session does not exist or moved on.
 */
export async function mergeWebsiteBrand(
  profileId: string,
  websiteUrl: string,
  brand: TOnboardingSession['brand'],
  options: { phases?: readonly TOnboardingPhase[]; dbClient?: DbOrTxClient } = {}
): Promise<TOnboardingSession | null> {
  const merge = async (client: DbOrTxClient) => {
    const session = await getOnboardingSessionForUpdate(profileId, client);
    if (!session) return null;
    if (options.phases && !options.phases.includes(session.phase)) return null;

    const business = session.business ?? {};
    const currentUrl =
      typeof business.websiteUrl === 'string'
        ? (normalizeWebsiteUrl(business.websiteUrl) ?? business.websiteUrl)
        : null;
    if (business.contextMode !== 'website' || currentUrl !== websiteUrl) return null;

    return updateOnboardingSession(profileId, { brand: { ...session.brand, ...brand } }, client);
  };

  try {
    return options.dbClient ? await merge(options.dbClient) : await db.transaction(merge);
  } catch (error) {
    console.error('mergeWebsiteBrand error:', error);
    throw new Error('Failed to save the website brand');
  }
}
