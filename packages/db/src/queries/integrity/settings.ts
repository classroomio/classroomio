import * as schema from '@db/schema';

import { and, eq, gte, isNotNull, lte, or, isNull, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type {
  TIntegrityExerciseSettings,
  TIntegrityOrgSettings,
  TNewIntegrityExerciseSettings,
  TNewIntegrityOrgSettings
} from '@db/types';

export type TIntegrityOrgSettingsValues = Partial<
  Omit<TNewIntegrityOrgSettings, 'orgId' | 'createdAt' | 'updatedAt' | 'updatedBy'>
>;
export type TIntegrityExerciseSettingsValues = Partial<
  Pick<
    TNewIntegrityExerciseSettings,
    | 'enabled'
    | 'studentVisibility'
    | 'indexSubmissions'
    | 'referenceText'
    | 'webSourcesEnabled'
    | 'processEvidenceEnabled'
  >
>;

export async function getIntegrityOrgSettings(
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityOrgSettings | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.integrityOrgSettings)
      .where(eq(schema.integrityOrgSettings.orgId, orgId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getIntegrityOrgSettings error:', error);
    throw new Error('Failed to get integrity org settings');
  }
}

export async function upsertIntegrityOrgSettings(
  orgId: string,
  values: TIntegrityOrgSettingsValues,
  updatedBy: string | null,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityOrgSettings> {
  try {
    const now = new Date().toISOString();
    const [row] = await dbClient
      .insert(schema.integrityOrgSettings)
      .values({ ...values, orgId, updatedBy, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.integrityOrgSettings.orgId,
        set: { ...values, updatedBy, updatedAt: now }
      })
      .returning();

    return row;
  } catch (error) {
    console.error('upsertIntegrityOrgSettings error:', error);
    throw new Error('Failed to save integrity org settings');
  }
}

export async function getIntegrityExerciseSettings(
  exerciseId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityExerciseSettings | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.integrityExerciseSettings)
      .where(eq(schema.integrityExerciseSettings.exerciseId, exerciseId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getIntegrityExerciseSettings error:', error);
    throw new Error('Failed to get integrity exercise settings');
  }
}

export async function upsertIntegrityExerciseSettings(
  exerciseId: string,
  values: TIntegrityExerciseSettingsValues,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityExerciseSettings> {
  try {
    const now = new Date().toISOString();
    const [row] = await dbClient
      .insert(schema.integrityExerciseSettings)
      .values({ ...values, exerciseId, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.integrityExerciseSettings.exerciseId,
        set: { ...values, updatedAt: now }
      })
      .returning();

    return row;
  } catch (error) {
    console.error('upsertIntegrityExerciseSettings error:', error);
    throw new Error('Failed to save integrity exercise settings');
  }
}

/**
 * Records an exercise-wide recheck unless one was recorded after `cutoffIso`. Returns the recorded time,
 * or null when the exercise was rechecked too recently.
 */
export async function claimIntegrityExerciseRecheck(
  exerciseId: string,
  cutoffIso: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  try {
    const now = new Date().toISOString();
    const rows = await dbClient
      .insert(schema.integrityExerciseSettings)
      .values({ exerciseId, lastRecheckAt: now, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.integrityExerciseSettings.exerciseId,
        set: { lastRecheckAt: now, updatedAt: now },
        setWhere: or(
          isNull(schema.integrityExerciseSettings.lastRecheckAt),
          lte(schema.integrityExerciseSettings.lastRecheckAt, cutoffIso)
        )
      })
      .returning({ exerciseId: schema.integrityExerciseSettings.exerciseId });

    return rows.length > 0 ? now : null;
  } catch (error) {
    console.error('claimIntegrityExerciseRecheck error:', error);
    throw new Error('Failed to claim integrity exercise recheck');
  }
}

/**
 * Clears the recheck recorded at `claimedAt`, so a recheck that was never scheduled does not hold the
 * cooldown. A newer claim is left alone.
 */
export async function releaseIntegrityExerciseRecheck(
  exerciseId: string,
  claimedAt: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.integrityExerciseSettings)
      .set({ lastRecheckAt: null, updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.integrityExerciseSettings.exerciseId, exerciseId),
          eq(schema.integrityExerciseSettings.lastRecheckAt, claimedAt)
        )
      );
  } catch (error) {
    console.error('releaseIntegrityExerciseRecheck error:', error);
    throw new Error('Failed to release integrity exercise recheck');
  }
}

export type TIntegrityDueExercise = {
  exerciseId: string;
  dueBy: string;
};

/**
 * Exercises whose due date passed between `fromIso` and `untilIso`, that have at least one integrity
 * check and have not been rechecked for their current due date.
 */
export async function listExercisesDueForIntegrityRecheck(
  fromIso: string,
  untilIso: string,
  limit: number,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityDueExercise[]> {
  try {
    const rows = await dbClient
      .selectDistinct({ exerciseId: schema.exercise.id, dueBy: schema.exercise.dueBy })
      .from(schema.exercise)
      .innerJoin(schema.integrityCheck, eq(schema.integrityCheck.exerciseId, schema.exercise.id))
      .leftJoin(schema.integrityExerciseSettings, eq(schema.integrityExerciseSettings.exerciseId, schema.exercise.id))
      .where(
        and(
          isNotNull(schema.exercise.dueBy),
          gte(schema.exercise.dueBy, fromIso),
          lte(schema.exercise.dueBy, untilIso),
          sql`${schema.integrityExerciseSettings.dueRecheckedFor} IS DISTINCT FROM ${schema.exercise.dueBy}`
        )
      )
      .limit(limit);

    return rows.flatMap((row) => (row.dueBy ? [{ exerciseId: row.exerciseId, dueBy: row.dueBy }] : []));
  } catch (error) {
    console.error('listExercisesDueForIntegrityRecheck error:', error);
    throw new Error('Failed to list exercises due for integrity recheck');
  }
}

export async function markIntegrityExerciseDueRechecked(
  exerciseId: string,
  dueBy: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    const now = new Date().toISOString();
    await dbClient
      .insert(schema.integrityExerciseSettings)
      .values({ exerciseId, dueRecheckedFor: dueBy, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.integrityExerciseSettings.exerciseId,
        set: { dueRecheckedFor: dueBy, updatedAt: now }
      });
  } catch (error) {
    console.error('markIntegrityExerciseDueRechecked error:', error);
    throw new Error('Failed to mark integrity exercise due recheck');
  }
}
