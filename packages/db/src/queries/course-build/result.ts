import * as schema from '@db/schema';

import { eq } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import type { TCourseBuildResult, TNewCourseBuildResult } from '@db/types';

/** Stores a build's result, replacing the one an earlier call recorded for the same job. */
export async function upsertCourseBuildResult(
  row: TNewCourseBuildResult,
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildResult | null> {
  try {
    const [stored] = await dbClient
      .insert(schema.courseBuildResult)
      .values(row)
      .onConflictDoUpdate({ target: schema.courseBuildResult.jobId, set: row })
      .returning();

    return stored ?? null;
  } catch (error) {
    console.error('upsertCourseBuildResult error:', error);
    throw new Error('Failed to record course build result');
  }
}

export async function getCourseBuildResultByJobId(
  jobId: string,
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildResult | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.courseBuildResult)
      .where(eq(schema.courseBuildResult.jobId, jobId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCourseBuildResultByJobId error:', error);
    throw new Error('Failed to fetch course build result');
  }
}

/** The mode of the onboarding starter job that started a build, or null when a build was not started from onboarding. */
export async function getCourseBuildStarterMode(jobId: string, dbClient: DbOrTxClient = db): Promise<string | null> {
  try {
    const [row] = await dbClient
      .select({ mode: schema.onboardingStarterJob.mode })
      .from(schema.onboardingStarterJob)
      .where(eq(schema.onboardingStarterJob.courseBuildJobId, jobId))
      .limit(1);

    return row?.mode ?? null;
  } catch (error) {
    console.error('getCourseBuildStarterMode error:', error);
    throw new Error('Failed to fetch the course build starter job');
  }
}
