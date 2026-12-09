/** The most time one question can record, in seconds. */
export const QUESTION_TIME_MAX_SECONDS = 3600;

/** The fewest students with a recorded time before a teacher sees a median time for a question. */
export const QUESTION_TIME_MIN_STUDENTS = 5;

/**
 * Returns whole seconds between 1 and `QUESTION_TIME_MAX_SECONDS`, or null when no time was recorded (missing, not a
 * finite number, zero or negative).
 */
export function clampQuestionTimeSeconds(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null;

  return Math.min(QUESTION_TIME_MAX_SECONDS, Math.max(1, Math.round(value)));
}
