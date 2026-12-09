import {
  getCohortCourseIdForGroupMember,
  listCohortCourseOverrides,
  type TCohortCourseOverride
} from '@cio/db/queries/cohort';
import { getGroupMemberIdByCourseAndProfile } from '@cio/db/queries/group';

type TOverrideField = Exclude<
  keyof TCohortCourseOverride,
  'id' | 'cohortCourseId' | 'lessonId' | 'exerciseId' | 'clearedFields' | 'createdAt' | 'updatedAt'
>;

/** The schedule overrides of the cohort a viewer studies a course in, keyed by lesson or exercise id. */
export type TViewerSchedule = {
  cohortCourseId: string;
  lessons: Map<string, TCohortCourseOverride>;
  exercises: Map<string, TCohortCourseOverride>;
};

/**
 * The cohort schedule for the enrollment a profile acts in on a course (the same enrollment their progress is written
 * to). Null for a Direct enrollment, or for a viewer with no enrollment.
 */
export async function getViewerSchedule(courseId: string, profileId: string): Promise<TViewerSchedule | null> {
  const groupMemberId = await getGroupMemberIdByCourseAndProfile(courseId, profileId);
  if (!groupMemberId) return null;

  const cohortCourseId = await getCohortCourseIdForGroupMember(groupMemberId);
  if (!cohortCourseId) return null;

  const overrides = await listCohortCourseOverrides(cohortCourseId);

  return {
    cohortCourseId,
    lessons: new Map(overrides.filter((row) => row.lessonId).map((row) => [row.lessonId!, row])),
    exercises: new Map(overrides.filter((row) => row.exerciseId).map((row) => [row.exerciseId!, row]))
  };
}

function resolveField<T>(override: TCohortCourseOverride, field: TOverrideField, base: T): T | null {
  if (override.clearedFields.includes(field)) return null;

  return (override[field] as T | null) ?? base;
}

/** Locked until `unlockAt` passes when the cohort schedules an unlock; otherwise the resolved `isUnlocked`. */
function resolveUnlocked(override: TCohortCourseOverride, base: boolean | null, now: Date): boolean | null {
  const unlockAt = resolveField<string | null>(override, 'unlockAt', null);
  if (unlockAt) return new Date(unlockAt) <= now;

  return resolveField(override, 'isUnlocked', base);
}

/** A lesson's schedule fields as the cohort sees them. Fields absent from `lesson` stay absent. */
export function applyLessonSchedule<
  T extends {
    lessonAt?: string | null;
    callUrl?: string | null;
    recordingUrl?: string | null;
    sessionDurationMinutes?: number | null;
    isUnlocked?: boolean | null;
  }
>(lesson: T, override: TCohortCourseOverride | undefined, now = new Date()): T {
  if (!override) return lesson;

  const resolved = { ...lesson };
  if ('lessonAt' in lesson) resolved.lessonAt = resolveField(override, 'lessonAt', lesson.lessonAt ?? null);
  if ('callUrl' in lesson) resolved.callUrl = resolveField(override, 'callUrl', lesson.callUrl ?? null);
  if ('recordingUrl' in lesson) {
    resolved.recordingUrl = resolveField(override, 'recordingUrl', lesson.recordingUrl ?? null);
  }
  if ('sessionDurationMinutes' in lesson) {
    resolved.sessionDurationMinutes = resolveField(
      override,
      'sessionDurationMinutes',
      lesson.sessionDurationMinutes ?? null
    );
  }
  if ('isUnlocked' in lesson) resolved.isUnlocked = resolveUnlocked(override, lesson.isUnlocked ?? null, now);

  return resolved;
}

/** An exercise's schedule fields as the cohort sees them. Fields absent from `exercise` stay absent. */
export function applyExerciseSchedule<T extends { dueBy?: string | null; isUnlocked?: boolean | null }>(
  exercise: T,
  override: TCohortCourseOverride | undefined,
  now = new Date()
): T {
  if (!override) return exercise;

  const resolved = { ...exercise };
  if ('dueBy' in exercise) resolved.dueBy = resolveField(override, 'dueBy', exercise.dueBy ?? null);
  if ('isUnlocked' in exercise) resolved.isUnlocked = resolveUnlocked(override, exercise.isUnlocked ?? null, now);

  return resolved;
}

/** Applies a cohort schedule to course content rows (lessons and exercises). */
export function applyScheduleToContentRows<
  T extends {
    id: string;
    type: string;
    lessonAt: string | null;
    callUrl: string | null;
    recordingUrl: string | null;
    sessionDurationMinutes: number | null;
    isUnlocked: boolean | null;
    dueBy: string | null;
  }
>(rows: T[], schedule: TViewerSchedule | null): T[] {
  if (!schedule) return rows;

  const now = new Date();

  return rows.map((row) => {
    const lessonOverride = schedule.lessons.get(row.id);
    if (lessonOverride) return applyLessonSchedule(row, lessonOverride, now);

    const exerciseOverride = schedule.exercises.get(row.id);
    if (exerciseOverride) return applyExerciseSchedule(row, exerciseOverride, now);

    return row;
  });
}
