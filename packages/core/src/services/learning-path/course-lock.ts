import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getCourseById } from '@cio/db/queries/course/course';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import {
  getCourseCompletionStatsForProfile,
  getCourseIdsInPath,
  getPathsContainingCourseForMember,
  hasLiveNonPathGrant
} from '@cio/db/queries/learning-path';

import { findPathOrderBlocker, isPathCourseUnlocked } from './path-course-state';

export interface TCoursePathLock {
  pathId: string;
  pathPublicId: string | null;
  pathName: string;
  blockingCourseId: string | null;
  blockingCourseTitle: string | null;
}

/**
 * The learning path that still locks a course for a learner, with the earlier course they must finish, or null
 * when the course opens. Course team members and org admins, learners with a live grant outside every path,
 * learners who already completed the course, and learners in any path that has unlocked the course (or does not
 * unlock in sequence) are never locked. A path where the course is unpublished does not lock it: the course is
 * not part of that path for learners. Same rule as `isPathCourseUnlocked`, which the path journey and progress
 * sync use.
 */
export async function getCoursePathLockForStudent(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TCoursePathLock | null> {
  const isTeam = await isCourseTeamMemberOrOrgAdmin(courseId, profileId, dbClient);
  if (isTeam) return null;

  const memberPaths = await getPathsContainingCourseForMember(courseId, profileId, dbClient);
  if (memberPaths.length === 0) return null;

  const hasNonPathGrant = await hasLiveNonPathGrant(courseId, profileId, dbClient);
  if (hasNonPathGrant) return null;

  let firstLock: { path: (typeof memberPaths)[number]; blockingCourseId: string } | null = null;
  let isRecordedComplete: boolean | null = null;

  for (const path of memberPaths) {
    if (!path.sequentialUnlock) return null;

    const courseIds = await getCourseIdsInPath(path.id, dbClient);
    const blockingCourseId = await findPathOrderBlocker(courseIds, courseId, profileId, dbClient);
    if (!blockingCourseId) return null;

    if (isRecordedComplete === null) {
      const stats = await getCourseCompletionStatsForProfile(courseId, profileId, dbClient);
      isRecordedComplete = stats.isRecordedComplete;
    }

    if (isPathCourseUnlocked({ orderUnlocked: false, hasNonPathGrant, isRecordedComplete })) return null;

    if (!firstLock) firstLock = { path, blockingCourseId };
  }

  if (!firstLock) return null;

  const [blockingCourse] = await getCourseById(firstLock.blockingCourseId, dbClient);

  return {
    pathId: firstLock.path.id,
    pathPublicId: firstLock.path.publicId ?? null,
    pathName: firstLock.path.name,
    blockingCourseId: firstLock.blockingCourseId,
    blockingCourseTitle: blockingCourse?.title ?? null
  };
}
