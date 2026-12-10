import { AppError, ErrorCodes } from '@api/utils/errors';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getCoursePathLockForStudent } from '@cio/core/services/learning-path/course-lock';

// Progress sync lives in core so the worker runs the same code; re-exported for API callers.
export {
  courseCompleteForPath,
  evaluatePathCompletion,
  syncCourseProgressInLearningPaths,
  syncPathProgressForMember,
  unlockedCourses,
  type TPathCompletionResult,
  type TProgressSyncOptions
} from '@cio/core/services/learning-path/progress-sync';

/** Throws 403 COURSE_LOCKED when a learning path still locks the course for the learner. */
export async function assertCourseNotLockedForStudent(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  const pathLock = await getCoursePathLockForStudent(courseId, profileId, dbClient);
  if (!pathLock) return;

  throw new AppError('Course is locked — complete the previous course first', ErrorCodes.COURSE_LOCKED, 403);
}
