import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  getMemberCourseProgress,
  getRequiredExerciseOutcomes,
  listCourseCompletionStatsForProfile,
  listCourseIdsWithLiveNonPathGrant,
  listLearningPathCourses,
  type TCourseCompletionStats,
  type TLearningPathCourseDetail,
  type TRequiredExerciseOutcome
} from '@cio/db/queries/learning-path';
import type { TLearningPath, TLearningPathMember, TLearningPathMemberCourse } from '@cio/db/types';
import {
  computePathCourseDueAt,
  DEFAULT_LEARNING_PATH_REQUIREMENT,
  isPathCourseRequirementMet,
  requirementNeedsExercise,
  resolvePathCourseRequirement,
  resolveRequiredPassThreshold,
  type TLearningPathCourseRequirement
} from '@cio/utils/functions/learning-path-course-rules';

export type TPathCourseStatus = 'LOCKED' | 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface TPathCourseState {
  pathCourse: TLearningPathCourseDetail;
  slot: TLearningPathCourseDetail;
  stats: TCourseCompletionStats;
  isUnlocked: boolean;
  isDone: boolean;
  /** Whole percent of counted items done, for display; requirement checks use the exact ratio. */
  progressPercent: number;
  status: TPathCourseStatus;
  /** The requirement evaluated, after falling back from a missing exercise. */
  requirement: TLearningPathCourseRequirement;
  requiredPassThreshold: number | null;
  requiredExercise: TRequiredExerciseOutcome | null;
  isMet: boolean;
  dueAt: string | null;
  cached: TLearningPathMemberCourse | null;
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

  return {
    pathCourse,
    slot: pathCourse,
    stats,
    isUnlocked,
    isDone,
    progressPercent,
    status,
    requirement: DEFAULT_LEARNING_PATH_REQUIREMENT,
    requiredPassThreshold: null,
    requiredExercise: null,
    isMet: isDone,
    dueAt: null,
    cached: null
  };
}

/** Whole-percent progress over counted lessons, exercises and activities; 100 when there are none. */
export function courseProgressPercent(stats: TCourseCompletionStats): number {
  const totalItems = stats.totalLessons + stats.totalExercises + stats.totalActivities;
  const completedItems = stats.completedLessons + stats.completedExercises + stats.completedActivities;

  return totalItems > 0 ? Math.round((completedItems * 100) / totalItems) : 100;
}

/** Exact (unrounded) percent of counted items done; 100 when there are none. For requirement checks. */
function exactCourseProgressPercent(stats: TCourseCompletionStats): number {
  const totalItems = stats.totalLessons + stats.totalExercises + stats.totalActivities;
  const completedItems = stats.completedLessons + stats.completedExercises + stats.completedActivities;

  return totalItems > 0 ? (completedItems * 100) / totalItems : 100;
}

function requirementStatus(isMet: boolean, progressPercent: number, isUnlocked: boolean): TPathCourseStatus {
  if (isMet) return 'COMPLETED';
  if (progressPercent > 0) return 'IN_PROGRESS';

  return isUnlocked ? 'NOT_STARTED' : 'LOCKED';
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
 * Every learner-visible course of a path for one member, in path order: live progress, the
 * requirement evaluated against it, sequential unlock and the member's due date. The single place
 * that decides whether a course is done or open in a path.
 */
export async function evaluateMemberPathCourses(
  path: Pick<TLearningPath, 'id' | 'sequentialUnlock'>,
  member: Pick<TLearningPathMember, 'id' | 'profileId' | 'enrolledAt'>,
  dbClient: DbOrTxClient = db
): Promise<TPathCourseState[]> {
  const [listedSlots, cachedRows] = await Promise.all([
    listLearningPathCourses(path.id, dbClient),
    getMemberCourseProgress(member.id, dbClient)
  ]);
  const slots = [...listedSlots].sort((left, right) => left.order - right.order);

  const cachedBySlot = new Map(cachedRows.map((row) => [row.learningPathCourseId, row]));
  const resolved = slots.map((slot) => {
    const { requirement } = resolvePathCourseRequirement(slot.requirement, Boolean(slot.requiredExercise));
    const requiredPassThreshold = requirementNeedsExercise(requirement.kind)
      ? resolveRequiredPassThreshold(requirement, slot.requiredExercise?.passThreshold)
      : null;

    return { slot, requirement, requiredPassThreshold };
  });

  const exerciseChecks = resolved.flatMap(({ requirement, requiredPassThreshold }) =>
    requirement.exerciseId && requiredPassThreshold != null
      ? [{ exerciseId: requirement.exerciseId, passThreshold: requiredPassThreshold }]
      : []
  );

  const courseIds = slots.map((slot) => slot.courseId);
  const [statsByCourseId, exerciseOutcomes, nonPathGrantCourseIds] = await Promise.all([
    listCourseCompletionStatsForProfile(courseIds, member.profileId, dbClient),
    getRequiredExerciseOutcomes(member.profileId, exerciseChecks, dbClient),
    listCourseIdsWithLiveNonPathGrant(courseIds, member.profileId, dbClient)
  ]);
  const nowIso = new Date().toISOString();
  let previousMet = true;

  return resolved.map(({ slot, requirement, requiredPassThreshold }) => {
    const stats = statsByCourseId.get(slot.courseId)!;
    const cached = cachedBySlot.get(slot.id) ?? null;
    const requiredExercise = requirement.exerciseId ? (exerciseOutcomes.get(requirement.exerciseId) ?? null) : null;
    const opened = Boolean(cached?.openedAt);
    const hasNonPathGrant = nonPathGrantCourseIds?.has(slot.courseId) ?? false;
    const orderUnlocked = path.sequentialUnlock ? previousMet : true;
    const unlockedByOrderOrGrant = orderUnlocked || hasNonPathGrant || stats.isRecordedComplete;
    const requirementMet = isPathCourseRequirementMet(requirement, {
      isCourseComplete: stats.isRecordedComplete,
      progressPercent: exactCourseProgressPercent(stats),
      requiredExercisePassed: requiredExercise?.passed ?? false,
      opened
    });
    let isMet = requirementMet;

    if (hasNoRequiredItems(stats)) {
      const reached = unlockedByOrderOrGrant || opened;

      isMet = reached && (requirementMet || requirement.kind === 'course_completion');
    }

    const isUnlocked = unlockedByOrderOrGrant || isMet;
    const progressPercent = hasNoRequiredItems(stats) ? (isMet ? 100 : 0) : courseProgressPercent(stats);
    const unlockedAt = isUnlocked ? (cached?.unlockedAt ?? nowIso) : null;
    const dueAt = computePathCourseDueAt(
      {
        dueKind: slot.dueKind,
        dueDate: slot.dueDate,
        dueDays: slot.dueDays,
        activeSince: slot.activeSince
      },
      { enrolledAt: member.enrolledAt, unlockedAt }
    );

    previousMet = previousMet && isMet;

    return {
      slot,
      stats,
      progressPercent,
      requirement,
      requiredPassThreshold,
      requiredExercise,
      isMet,
      cached,
      pathCourse: slot,
      isDone: isMet,
      status: requirementStatus(isMet, progressPercent, isUnlocked),
      isUnlocked,
      dueAt
    };
  });
}

export interface TPathRequirementBlocker {
  blockingCourseId: string;
  blockingCourseTitle: string;
}

/**
 * The first earlier course whose path requirement the member has not met, or null when the
 * member may open `courseId` in this path. Following each course's configured requirement, so meeting a progress or exercise requirement
 * clears the order even though the course itself is not complete.
 */
export async function findPathRequirementBlocker(
  path: Pick<TLearningPath, 'id' | 'sequentialUnlock'>,
  member: Pick<TLearningPathMember, 'id' | 'profileId' | 'enrolledAt'>,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TPathRequirementBlocker | null> {
  const states = await evaluateMemberPathCourses(path, member, dbClient);
  const targetIndex = states.findIndex((state) => state.slot.courseId === courseId);

  if (targetIndex === -1) return null;

  const target = states[targetIndex];

  if (target.isUnlocked) return null;

  const blocker = states.slice(0, targetIndex).find((state) => !state.isMet);

  if (!blocker) return null;

  return { blockingCourseId: blocker.slot.courseId, blockingCourseTitle: blocker.slot.title };
}
