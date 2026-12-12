import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  getCourseCompletionStatsForProfile,
  listCourseCompletionStatsForProfile,
  listCourseIdsWithLiveNonPathGrant,
  listLearningPathCourses,
  type TCourseCompletionStats,
  type TLearningPathCourseDetail
} from '@cio/db/queries/learning-path';
import type { TLearningPath } from '@cio/db/types';

export type TPathCourseStatus = 'LOCKED' | 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface TPathCourseState {
  pathCourse: TLearningPathCourseDetail;
  stats: TCourseCompletionStats;
  isUnlocked: boolean;
  isDone: boolean;
  /** Whole percent of counted items done; for a course with none, 100 once done and 0 before. */
  progressPercent: number;
  status: TPathCourseStatus;
}

/** Whether a course has no lessons or exercises that count toward completion, and no activities. */
export function hasNoRequiredItems(stats: TCourseCompletionStats): boolean {
  return stats.totalLessons + stats.totalExercises + stats.totalActivities === 0;
}

/**
 * For each course of a path in order, whether the order alone lets the learner open it: always
 * when the path can be taken in any order, otherwise once every course before it clears the order
 * (`TCourseCompletionStats.isComplete`). Same rule as `previousPathCoursesClearSql`.
 */
export function orderUnlockStates(clearsOrder: boolean[], sequentialUnlock: boolean): boolean[] {
  if (!sequentialUnlock) return clearsOrder.map(() => true);

  let previousClear = true;

  return clearsOrder.map((clears) => {
    const isOpen = previousClear;
    previousClear = previousClear && clears;

    return isOpen;
  });
}

/**
 * Whether a learner may open a path course: the order lets them, they hold the course outside
 * learning paths, or they already completed it. Same rule as `pathCourseIsUnlockedSql`.
 */
export function isPathCourseUnlocked(input: {
  orderUnlocked: boolean;
  hasNonPathGrant: boolean;
  isRecordedComplete: boolean;
}): boolean {
  return input.orderUnlocked || input.hasNonPathGrant || input.isRecordedComplete;
}

/**
 * Whether a path course counts as done for the learner: its completion was recorded, or it has
 * nothing to complete and they have reached it. Same rule as `pathCourseIsDoneSql`.
 */
export function isPathCourseDone(input: {
  isRecordedComplete: boolean;
  hasNoRequiredItems: boolean;
  isUnlocked: boolean;
}): boolean {
  return input.isRecordedComplete || (input.hasNoRequiredItems && input.isUnlocked);
}

/** Builds a course's state in its path from its stats and whether the learner may open it. */
export function toPathCourseState(
  pathCourse: TLearningPathCourseDetail,
  stats: TCourseCompletionStats,
  isUnlocked: boolean
): TPathCourseState {
  const totalItems = stats.totalLessons + stats.totalExercises + stats.totalActivities;
  const completedItems = stats.completedLessons + stats.completedExercises + stats.completedActivities;
  const isDone = isPathCourseDone({
    isRecordedComplete: stats.isRecordedComplete,
    hasNoRequiredItems: totalItems === 0,
    isUnlocked
  });
  const emptyCourseProgress = isDone ? 100 : 0;
  const progressPercent = totalItems > 0 ? Math.round((completedItems * 100) / totalItems) : emptyCourseProgress;

  let status: TPathCourseStatus = isUnlocked ? 'NOT_STARTED' : 'LOCKED';
  if (isDone) {
    status = 'COMPLETED';
  } else if (progressPercent > 0) {
    status = 'IN_PROGRESS';
  }

  return { pathCourse, stats, isUnlocked, isDone, progressPercent, status };
}

/**
 * Every course learners see in the path, in path order, for one learner: live progress, whether
 * they may open it and whether it counts as done. The single place progress sync and path
 * completion decide this; the path journey runs the same rules in SQL.
 */
export async function evaluatePathCourses(
  path: Pick<TLearningPath, 'id' | 'sequentialUnlock'>,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TPathCourseState[]> {
  const pathCourses = await listLearningPathCourses(path.id, dbClient);
  const sortedPathCourses = [...pathCourses].sort((a, b) => a.order - b.order);
  const courseIds = sortedPathCourses.map((pathCourse) => pathCourse.courseId);

  const [statsByCourseId, nonPathGrantCourseIds] = await Promise.all([
    listCourseCompletionStatsForProfile(courseIds, profileId, dbClient),
    listCourseIdsWithLiveNonPathGrant(courseIds, profileId, dbClient)
  ]);
  const statsList = courseIds.map((courseId) => statsByCourseId.get(courseId)!);

  const orderUnlocked = orderUnlockStates(
    statsList.map((stats) => stats.isComplete),
    path.sequentialUnlock
  );

  return sortedPathCourses.map((pathCourse, index) => {
    const stats = statsList[index];
    const isUnlocked = isPathCourseUnlocked({
      orderUnlocked: orderUnlocked[index],
      hasNonPathGrant: nonPathGrantCourseIds.has(pathCourse.courseId),
      isRecordedComplete: stats.isRecordedComplete
    });

    return toPathCourseState(pathCourse, stats, isUnlocked);
  });
}

/**
 * The first course before `courseId` in a path's order that does not clear it, or null when the
 * order lets the learner open the course. Reads courses one at a time and stops at that course,
 * so opening a course early in a long path stays cheap. Same rule as {@link orderUnlockStates}
 * for a path that unlocks in order; `courseIds` are the path's visible courses in order.
 */
export async function findPathOrderBlocker(
  courseIds: string[],
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  const position = courseIds.indexOf(courseId);
  const earlierCourseIds = position === -1 ? [] : courseIds.slice(0, position);

  for (const earlierCourseId of earlierCourseIds) {
    const stats = await getCourseCompletionStatsForProfile(earlierCourseId, profileId, dbClient);
    if (!stats.isComplete) return earlierCourseId;
  }

  return null;
}
