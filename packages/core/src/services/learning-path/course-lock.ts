import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import {
  getMemberByPathAndProfile,
  getPathsContainingCourseForMember,
  hasLiveNonPathGrant
} from '@cio/db/queries/learning-path';

import { findPathRequirementBlocker } from './path-course-state';

export interface TCoursePathLock {
  pathId: string;
  pathPublicId: string | null;
  pathName: string;
  blockingCourseId: string | null;
  blockingCourseTitle: string | null;
}

/**
 * The learning path that still locks a course for a learner, with the earlier course whose path
 * requirement they must meet next, or null when the course opens. Course team members and org
 * admins, learners with a live grant outside every path, learners who already completed the
 * course, and learners in any path that has unlocked the course (or does not unlock in sequence)
 * are never locked. A path where the course is unpublished does not lock it: the course is not
 * part of that path for learners. Same requirement evaluation as the path journey
 * (`evaluateMemberPathCourses`), so meeting a progress or exercise requirement opens the next
 * course even though the earlier course itself is not complete.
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

  let firstLock: { path: (typeof memberPaths)[number]; blockingCourseId: string; blockingCourseTitle: string } | null =
    null;

  for (const path of memberPaths) {
    if (!path.sequentialUnlock) return null;

    const member = await getMemberByPathAndProfile(path.id, profileId, dbClient);
    if (!member) continue;

    const blocker = await findPathRequirementBlocker(path, member, courseId, dbClient);
    if (!blocker) return null;

    if (!firstLock) {
      firstLock = {
        path,
        blockingCourseId: blocker.blockingCourseId,
        blockingCourseTitle: blocker.blockingCourseTitle
      };
    }
  }

  if (!firstLock) return null;

  return {
    pathId: firstLock.path.id,
    pathPublicId: firstLock.path.publicId ?? null,
    pathName: firstLock.path.name,
    blockingCourseId: firstLock.blockingCourseId,
    blockingCourseTitle: firstLock.blockingCourseTitle
  };
}
