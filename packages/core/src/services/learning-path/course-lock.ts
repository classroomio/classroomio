import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getCourseById } from '@cio/db/queries/course/course';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import {
  getCourseIdsInPath,
  getPathsContainingCourseForMember,
  hasLiveNonPathGrant
} from '@cio/db/queries/learning-path';

import { unlockedCourses } from './progress-sync';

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
 * and learners in any path that has unlocked the course (or does not unlock in sequence) are never locked.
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

  const hasStandaloneGrant = await hasLiveNonPathGrant(courseId, profileId, dbClient);
  if (hasStandaloneGrant) return null;

  let firstLock: { path: (typeof memberPaths)[number]; blockingCourseId: string | null } | null = null;

  for (const path of memberPaths) {
    if (!path.sequentialUnlock) return null;

    const courseIds = await getCourseIdsInPath(path.id, dbClient);
    const unlocked = await unlockedCourses({ sequentialUnlock: true, courseIds }, profileId, dbClient);
    if (unlocked.includes(courseId)) return null;

    if (!firstLock) firstLock = { path, blockingCourseId: unlocked.at(-1) ?? null };
  }

  if (!firstLock) return null;

  const [blockingCourse] = firstLock.blockingCourseId ? await getCourseById(firstLock.blockingCourseId, dbClient) : [];

  return {
    pathId: firstLock.path.id,
    pathPublicId: firstLock.path.publicId ?? null,
    pathName: firstLock.path.name,
    blockingCourseId: firstLock.blockingCourseId,
    blockingCourseTitle: blockingCourse?.title ?? null
  };
}
