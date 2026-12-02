export const COURSE_MERGE_STATUS_VALUES = [
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'REVERTING',
  'REVERTED',
  'FINALIZED'
] as const;

export type TCourseMergeStatus = (typeof COURSE_MERGE_STATUS_VALUES)[number];

/** Days after a merge completes during which it can be undone. */
export const COURSE_MERGE_UNDO_WINDOW_DAYS = 30;

/** Course status of a copy folded into another course by a merge. */
export const COURSE_STATUS_MERGED = 'MERGED';

/** The steps a merge job reports, in the order it runs them. */
export const COURSE_MERGE_STEPS = ['matching', 'enrollments', 'activity', 'schedules', 'archive'] as const;

export type TCourseMergeStep = (typeof COURSE_MERGE_STEPS)[number];

export type TCourseMergeProgress = {
  copiesTotal: number;
  copiesDone: number;
  currentStep: TCourseMergeStep | null;
  /** Rows each step has moved so far, across every copy. */
  counts: Partial<Record<TCourseMergeStep, number>>;
};
