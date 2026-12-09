export const LEARNING_PATH_REQUIREMENT_KINDS = [
  'course_completion',
  'progress',
  'exercise',
  'progress_and_exercise',
  'none'
] as const;

export type TLearningPathRequirementKind = (typeof LEARNING_PATH_REQUIREMENT_KINDS)[number];

export interface TLearningPathCourseRequirement {
  kind: TLearningPathRequirementKind;
  minProgressPercent?: number;
  exerciseId?: string;
  /** Overrides the exercise's own pass mark for this path only. */
  passThreshold?: number;
}

export const DEFAULT_LEARNING_PATH_REQUIREMENT: TLearningPathCourseRequirement = { kind: 'course_completion' };

export const LEARNING_PATH_DUE_KINDS = ['none', 'absolute', 'relative_to_enrolment', 'relative_to_unlock'] as const;

export type TLearningPathDueKind = (typeof LEARNING_PATH_DUE_KINDS)[number];

/** Pass mark used when neither the path nor the exercise sets one, matching the `passed` completion policy. */
export const DEFAULT_EXERCISE_PASS_THRESHOLD = 100;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export function requirementNeedsProgress(kind: TLearningPathRequirementKind): boolean {
  return kind === 'progress' || kind === 'progress_and_exercise';
}

export function requirementNeedsExercise(kind: TLearningPathRequirementKind): boolean {
  return kind === 'exercise' || kind === 'progress_and_exercise';
}

export interface TResolvedPathCourseRequirement {
  requirement: TLearningPathCourseRequirement;
  /** The stored requirement names an exercise that no longer belongs to the course. */
  needsAttention: boolean;
}

/**
 * The requirement a slot is evaluated with: the stored one, or course completion when it names an
 * exercise that is gone from the course.
 */
export function resolvePathCourseRequirement(
  stored: TLearningPathCourseRequirement | null | undefined,
  requiredExerciseExists: boolean
): TResolvedPathCourseRequirement {
  const requirement = stored ?? DEFAULT_LEARNING_PATH_REQUIREMENT;

  if (requirementNeedsExercise(requirement.kind) && !requiredExerciseExists) {
    return { requirement: DEFAULT_LEARNING_PATH_REQUIREMENT, needsAttention: true };
  }

  return { requirement, needsAttention: false };
}

/** Pass mark for the required exercise: the path override, then the exercise's own, then 100. */
export function resolveRequiredPassThreshold(
  requirement: TLearningPathCourseRequirement,
  exercisePassThreshold: number | null | undefined
): number {
  return requirement.passThreshold ?? exercisePassThreshold ?? DEFAULT_EXERCISE_PASS_THRESHOLD;
}

export interface TPathCourseRequirementFacts {
  /** Recorded course completion, as the course's own rules decided it. */
  isCourseComplete: boolean;
  /** Whole percent of counted lessons, exercises and activities done; 100 for an empty course. */
  progressPercent: number;
  requiredExercisePassed: boolean;
  /** The learner has opened the course through this path. */
  opened: boolean;
}

/** Whether a learner has met a course's requirement in one path. Pass an already resolved requirement. */
export function isPathCourseRequirementMet(
  requirement: TLearningPathCourseRequirement,
  facts: TPathCourseRequirementFacts
): boolean {
  const progressMet = facts.progressPercent >= (requirement.minProgressPercent ?? 100);

  switch (requirement.kind) {
    case 'course_completion':
      return facts.isCourseComplete;
    case 'progress':
      return progressMet;
    case 'exercise':
      return facts.requiredExercisePassed;
    case 'progress_and_exercise':
      return progressMet && facts.requiredExercisePassed;
    case 'none':
      return facts.opened || facts.isCourseComplete;
  }
}

/** Sequential unlock over slots in path order: a slot opens once every slot before it is met. */
export function sequentialUnlockStates(requirementMet: boolean[], sequentialUnlock: boolean): boolean[] {
  if (!sequentialUnlock) return requirementMet.map(() => true);

  let previousMet = true;

  return requirementMet.map((isMet) => {
    const isUnlocked = previousMet;
    previousMet = previousMet && isMet;

    return isUnlocked;
  });
}

export interface TPathCourseDueSettings {
  dueKind: TLearningPathDueKind;
  dueDate: string | null;
  dueDays: number | null;
  /** When the slot last became available to learners. */
  activeSince: string;
}

export interface TPathMemberDueContext {
  enrolledAt: string;
  unlockedAt: string | null;
}

function laterOf(left: string, right: string): number {
  return Math.max(new Date(left).getTime(), new Date(right).getTime());
}

/**
 * When a course is due for one member, or null. Relative due dates never start before the slot
 * became available, and "days after unlocking" has no due date until the course unlocks.
 */
export function computePathCourseDueAt(settings: TPathCourseDueSettings, member: TPathMemberDueContext): string | null {
  switch (settings.dueKind) {
    case 'none':
      return null;
    case 'absolute':
      return settings.dueDate ? new Date(settings.dueDate).toISOString() : null;
    case 'relative_to_enrolment': {
      if (settings.dueDays == null) return null;

      return new Date(laterOf(member.enrolledAt, settings.activeSince) + settings.dueDays * DAY_MS).toISOString();
    }
    case 'relative_to_unlock': {
      if (settings.dueDays == null || !member.unlockedAt) return null;

      return new Date(laterOf(member.unlockedAt, settings.activeSince) + settings.dueDays * DAY_MS).toISOString();
    }
  }
}

export type TPathCourseDueState =
  | { state: 'none' }
  | { state: 'met' }
  | { state: 'upcoming'; dueAt: string; daysRemaining: number }
  | { state: 'due_soon'; dueAt: string; hoursRemaining: number }
  | { state: 'overdue'; dueAt: string; daysOverdue: number; hoursOverdue: number };

/**
 * What a learner sees for a due date: hours left inside the last day, then days or hours overdue.
 * A met requirement never shows as due.
 */
export function getPathCourseDueState(
  dueAt: string | null,
  requirementMet: boolean,
  now: Date = new Date()
): TPathCourseDueState {
  if (requirementMet) return { state: 'met' };
  if (!dueAt) return { state: 'none' };

  const remainingMs = new Date(dueAt).getTime() - now.getTime();

  if (remainingMs >= DAY_MS) {
    return { state: 'upcoming', dueAt, daysRemaining: Math.floor(remainingMs / DAY_MS) };
  }

  if (remainingMs >= 0) {
    return { state: 'due_soon', dueAt, hoursRemaining: Math.max(1, Math.ceil(remainingMs / HOUR_MS)) };
  }

  const overdueMs = -remainingMs;

  return {
    state: 'overdue',
    dueAt,
    daysOverdue: Math.floor(overdueMs / DAY_MS),
    hoursOverdue: Math.max(1, Math.floor(overdueMs / HOUR_MS))
  };
}

export interface TPathReminderSettings {
  reminderDaysBefore: number[];
  overdueReminderEveryDays: number;
  overdueReminderLimit: number;
}

export interface TPathReminderState {
  dueAt: string;
  lastReminderKind: string | null;
  lastReminderSentAt: string | null;
  overdueReminderCount: number;
}

export type TPathReminder = { kind: 'due_soon'; daysBefore: number } | { kind: 'overdue' };

export const OVERDUE_REMINDER_KIND = 'overdue';

export function dueSoonReminderKind(daysBefore: number): string {
  return `due_soon:${daysBefore}`;
}

function parseDueSoonDays(kind: string | null): number | null {
  if (!kind?.startsWith('due_soon:')) return null;

  const days = Number(kind.slice('due_soon:'.length));

  return Number.isFinite(days) ? days : null;
}

/** The nearest "days before" threshold already reached for a due date, or null. */
function crossedDueSoonThreshold(dueAt: string, reminderDaysBefore: number[], now: Date): number | null {
  const remainingMs = new Date(dueAt).getTime() - now.getTime();
  if (remainingMs < 0) return null;

  const crossed = reminderDaysBefore.filter((days) => days > 0 && remainingMs <= days * DAY_MS);
  if (crossed.length === 0) return null;

  return Math.min(...crossed);
}

/**
 * The reminder marker to store when a due date is first set or changes, so thresholds already
 * reached at that moment never fire for the change itself.
 */
export function reminderBaselineKind(
  dueAt: string,
  reminderDaysBefore: number[],
  now: Date = new Date()
): string | null {
  if (new Date(dueAt).getTime() < now.getTime()) return OVERDUE_REMINDER_KIND;

  const threshold = crossedDueSoonThreshold(dueAt, reminderDaysBefore, now);

  return threshold == null ? null : dueSoonReminderKind(threshold);
}

/**
 * The reminder to send now for one member's course, or null. Due-soon reminders fire once per
 * threshold; overdue ones start a day after the due date and repeat every `overdueReminderEveryDays`
 * up to `overdueReminderLimit`.
 */
export function nextPathCourseReminder(
  state: TPathReminderState,
  settings: TPathReminderSettings,
  now: Date = new Date()
): TPathReminder | null {
  const dueMs = new Date(state.dueAt).getTime();
  const nowMs = now.getTime();

  if (nowMs < dueMs) {
    const threshold = crossedDueSoonThreshold(state.dueAt, settings.reminderDaysBefore, now);
    if (threshold == null) return null;
    if (state.lastReminderKind === OVERDUE_REMINDER_KIND) return null;

    const lastDays = parseDueSoonDays(state.lastReminderKind);
    if (lastDays != null && lastDays <= threshold) return null;

    return { kind: 'due_soon', daysBefore: threshold };
  }

  if (nowMs < dueMs + DAY_MS) return null;
  if (state.overdueReminderCount >= settings.overdueReminderLimit) return null;

  if (state.lastReminderKind !== OVERDUE_REMINDER_KIND) return { kind: 'overdue' };

  const lastSentMs = state.lastReminderSentAt ? new Date(state.lastReminderSentAt).getTime() : dueMs;
  if (nowMs - lastSentMs < settings.overdueReminderEveryDays * DAY_MS) return null;

  return { kind: 'overdue' };
}

export const ESTIMATE_WORDS_PER_MINUTE = 200;
export const ESTIMATE_MINUTES_PER_QUESTION = 1;

export interface TCourseContentVolume {
  videoSeconds: number;
  words: number;
  questions: number;
}

/** Minutes to work through a course's content: video length, reading time and an allowance per question. */
export function estimateCourseMinutes(volume: TCourseContentVolume): number {
  const minutes =
    volume.videoSeconds / 60 +
    volume.words / ESTIMATE_WORDS_PER_MINUTE +
    volume.questions * ESTIMATE_MINUTES_PER_QUESTION;

  return Math.ceil(minutes);
}

/** A course's time to complete: the admin's estimate when set, otherwise the computed one. */
export function resolveCourseMinutes(
  estimatedMinutes: number | null | undefined,
  volume: TCourseContentVolume
): number {
  return estimatedMinutes ?? estimateCourseMinutes(volume);
}

/** A path's time to complete: the admin override when set, otherwise the sum over its visible courses. */
export function resolvePathMinutes(overrideMinutes: number | null | undefined, courseMinutes: number[]): number {
  return overrideMinutes ?? courseMinutes.reduce((total, minutes) => total + minutes, 0);
}
