import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  getCourseCompletionStatsForProfile,
  getMemberCourseProgress,
  getRequiredExerciseOutcomes,
  listLearningPathCourses,
  type TCourseCompletionStats,
  type TLearningPathCourseDetail,
  type TRequiredExerciseOutcome
} from '@cio/db/queries/learning-path';
import type { TLearningPath, TLearningPathMember, TLearningPathMemberCourse } from '@cio/db/types';
import {
  computePathCourseDueAt,
  isPathCourseRequirementMet,
  requirementNeedsExercise,
  resolvePathCourseRequirement,
  resolveRequiredPassThreshold,
  sequentialUnlockStates,
  type TLearningPathCourseRequirement
} from '@cio/utils/functions/learning-path-course-rules';

export interface TPathCourseState {
  slot: TLearningPathCourseDetail;
  stats: TCourseCompletionStats;
  /** Whole percent of counted items done; 100 for a course with none, as the cache stores it. */
  progressPercent: number;
  /** The requirement evaluated, after falling back from a missing exercise. */
  requirement: TLearningPathCourseRequirement;
  requiredPassThreshold: number | null;
  requiredExercise: TRequiredExerciseOutcome | null;
  isMet: boolean;
  isUnlocked: boolean;
  dueAt: string | null;
  cached: TLearningPathMemberCourse | null;
}

/** Whole-percent progress over counted lessons, exercises and activities; 100 when there are none. */
export function courseProgressPercent(stats: TCourseCompletionStats): number {
  const totalItems = stats.totalLessons + stats.totalExercises + stats.totalActivities;
  const completedItems = stats.completedLessons + stats.completedExercises + stats.completedActivities;

  return totalItems > 0 ? Math.round((completedItems * 100) / totalItems) : 100;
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
  const [slots, cachedRows] = await Promise.all([
    listLearningPathCourses(path.id, dbClient),
    getMemberCourseProgress(member.id, dbClient)
  ]);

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

  const [statsList, exerciseOutcomes] = await Promise.all([
    Promise.all(slots.map((slot) => getCourseCompletionStatsForProfile(slot.courseId, member.profileId, dbClient))),
    getRequiredExerciseOutcomes(member.profileId, exerciseChecks, dbClient)
  ]);

  const evaluated = resolved.map(({ slot, requirement, requiredPassThreshold }, index) => {
    const stats = statsList[index];
    const progressPercent = courseProgressPercent(stats);
    const cached = cachedBySlot.get(slot.id) ?? null;
    const requiredExercise = requirement.exerciseId ? (exerciseOutcomes.get(requirement.exerciseId) ?? null) : null;
    const isMet = isPathCourseRequirementMet(requirement, {
      isCourseComplete: stats.isComplete,
      progressPercent,
      requiredExercisePassed: requiredExercise?.passed ?? false,
      opened: Boolean(cached?.openedAt)
    });

    return { slot, stats, progressPercent, requirement, requiredPassThreshold, requiredExercise, isMet, cached };
  });

  const unlockStates = sequentialUnlockStates(
    evaluated.map((state) => state.isMet),
    path.sequentialUnlock
  );
  const nowIso = new Date().toISOString();

  return evaluated.map((state, index) => {
    const isUnlocked = unlockStates[index] || state.isMet;
    const unlockedAt = isUnlocked ? (state.cached?.unlockedAt ?? nowIso) : null;
    const dueAt = computePathCourseDueAt(
      {
        dueKind: state.slot.dueKind,
        dueDate: state.slot.dueDate,
        dueDays: state.slot.dueDays,
        activeSince: state.slot.activeSince
      },
      { enrolledAt: member.enrolledAt, unlockedAt }
    );

    return { ...state, isUnlocked, dueAt };
  });
}
