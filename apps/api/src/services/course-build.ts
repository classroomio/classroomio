import type { DbOrTxClient } from '@cio/db/drizzle';
import {
  countCourseBuildJobsSince,
  getLatestCourseBuildJob,
  listCourseBuildCourses
} from '@cio/db/queries/course-build';
import { startCourseBuild } from '@cio/core/services/course-builder/build';
import { isCourseBuildAvailable } from '@cio/core/services/onboarding/index';
import { COURSE_BUILD_STARTS_PER_DAY } from '@cio/utils/constants/course-build';
import { assertEmailVerified } from '@api/services/onboarding/email-verification';
import { AppError, ErrorCodes } from '@api/utils/errors';

const RETRYABLE_STATUSES = new Set(['FAILED', 'NOTHING_TO_BUILD']);
const RETRY_WINDOW_MS = 24 * 60 * 60_000;

/**
 * Refuses a new build when the organization has already started `COURSE_BUILD_STARTS_PER_DAY` builds in the last 24
 * hours. Call it from a `startCourseBuild` check so the count and the insert share the build-start lock.
 */
export async function assertDailyCourseBuildCap(organizationId: string, dbClient: DbOrTxClient) {
  const windowStart = new Date(Date.now() - RETRY_WINDOW_MS).toISOString();
  const recentBuilds = await countCourseBuildJobsSince(organizationId, windowStart, dbClient);
  if (recentBuilds >= COURSE_BUILD_STARTS_PER_DAY) {
    throw new AppError('Too many course builds today', ErrorCodes.COURSE_BUILD_RETRY_LIMIT, 429);
  }
}

/**
 * Refuses a retry of build `latestId` unless it is still the organization's latest build, ended without courses, and
 * the organization has started fewer than `COURSE_BUILD_STARTS_PER_DAY` builds in the last 24 hours.
 */
async function assertRetryAllowed(organizationId: string, latestId: string, dbClient: DbOrTxClient) {
  const latest = await getLatestCourseBuildJob(organizationId, dbClient);
  if (!latest || latest.id !== latestId || !RETRYABLE_STATUSES.has(latest.status)) {
    throw new AppError('The latest build is still running or finished', ErrorCodes.CONFLICT, 409);
  }

  const courses = await listCourseBuildCourses(latest.id, dbClient);
  if (courses.some((course) => course.status === 'READY')) {
    throw new AppError('The latest build already created courses', ErrorCodes.CONFLICT, 409);
  }

  await assertDailyCourseBuildCap(organizationId, dbClient);
}

/**
 * Starts a new build with the scope of the organization's latest one, when that build failed or found nothing to
 * build. Throws EMAIL_NOT_VERIFIED (403) until the actor's email is verified, NOT_FOUND (404) when there is no build,
 * CONFLICT (409) when one is running or already created courses, COURSE_BUILD_UNAVAILABLE (409) when course building is
 * off, and COURSE_BUILD_RETRY_LIMIT (429) past the daily cap.
 */
export async function retryLatestCourseBuild(organizationId: string, profileId: string) {
  await assertEmailVerified(profileId);

  if (!isCourseBuildAvailable()) {
    throw new AppError('Course building is not available', ErrorCodes.COURSE_BUILD_UNAVAILABLE, 409);
  }

  const latest = await getLatestCourseBuildJob(organizationId);
  if (!latest) throw new AppError('No course build to retry', ErrorCodes.NOT_FOUND, 404);

  const scope = latest.scope as Parameters<typeof startCourseBuild>[0]['scope'];

  return startCourseBuild(
    { organizationId, profileId, scope },
    { check: (dbClient) => assertRetryAllowed(organizationId, latest.id, dbClient) }
  );
}
