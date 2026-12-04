import * as schema from '@db/schema';

import { eq, inArray, sql } from 'drizzle-orm';

import { db, lockDb, type DbOrTxClient } from '@db/drizzle';
import type { TCourseBuildResult, TNewCourseBuildResult } from '@db/types';
import type { TCourseImportDraftWarning } from '@cio/utils/validation/course-import';

/**
 * Runs `work` while holding the build's result lock, so concurrent settlements of one build read its spend and
 * replace its result one after the other: the last writer always saw the latest spend. The lock lives in its own
 * transaction on `lockDb`, so it never takes a connection from `db` that the work under it needs.
 */
export async function withCourseBuildResultLock<Result>(jobId: string, work: () => Promise<Result>): Promise<Result> {
  return lockDb.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`course_build_result:${jobId}`}))`);

    return work();
  });
}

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

/** The warnings of the course import drafts a build's courses were published from, by draft id. */
export async function listCourseImportDraftWarnings(
  draftIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Record<string, TCourseImportDraftWarning[]>> {
  if (!draftIds.length) return {};

  try {
    const rows = await dbClient
      .select({ id: schema.courseImportDraft.id, warnings: schema.courseImportDraft.warnings })
      .from(schema.courseImportDraft)
      .where(inArray(schema.courseImportDraft.id, draftIds));

    return Object.fromEntries(rows.map((row) => [row.id, row.warnings]));
  } catch (error) {
    console.error('listCourseImportDraftWarnings error:', error);
    throw new Error('Failed to fetch course import draft warnings');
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
