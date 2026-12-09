import { AppError, ErrorCodes } from '@api/utils/errors';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getMemberPathLinksForCourse, hasLiveNonPathGrant } from '@cio/db/queries/learning-path';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import { isCourseOpenInPath } from '@cio/core/services/learning-path/progress-sync';

// Progress sync lives in core so the worker runs the same code; re-exported for API callers.
export {
  evaluatePathCompletion,
  isCourseOpenInPath,
  syncCourseProgressInLearningPaths,
  syncPathProgressForMember,
  type TPathCompletionOptions,
  type TPathCompletionResult,
  type TProgressSyncOptions
} from '@cio/core/services/learning-path/progress-sync';

/**
 * Throws 403 unless a student may open a course they hold only through learning paths. Course team
 * members, org admins, learners with any non-path grant, and learners whose paths do not link the
 * course pass. Otherwise at least one of their paths must be unpaused, show the course and have it
 * unlocked: `LEARNING_PATH_PAUSED`, `LEARNING_PATH_COURSE_HIDDEN` or `COURSE_LOCKED` says which
 * rule blocked it.
 */
export async function assertCourseNotLockedForStudent(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  const isTeam = await isCourseTeamMemberOrOrgAdmin(courseId, profileId, dbClient);
  if (isTeam) return;

  const links = await getMemberPathLinksForCourse(courseId, profileId, dbClient);
  if (links.length === 0) return;

  const hasStandaloneGrant = await hasLiveNonPathGrant(courseId, profileId, dbClient);
  if (hasStandaloneGrant) return;

  for (const link of links) {
    if (
      !link.path.pausedAt &&
      link.isVisible &&
      (await isCourseOpenInPath(link.path, link.member, courseId, dbClient))
    ) {
      return;
    }
  }

  if (links.every((link) => link.path.pausedAt)) {
    throw new AppError('This learning path is paused', ErrorCodes.LEARNING_PATH_PAUSED, 403);
  }

  if (links.every((link) => link.path.pausedAt || !link.isVisible)) {
    throw new AppError(
      'This course is not available in the learning path',
      ErrorCodes.LEARNING_PATH_COURSE_HIDDEN,
      403
    );
  }

  throw new AppError('Course is locked — complete the previous course first', ErrorCodes.COURSE_LOCKED, 403);
}
