import * as z from 'zod';

/** Most courses one merge folds into a primary. */
export const COURSE_MERGE_MAX_COPIES = 20;

export const ZCourseMergeSelection = z
  .object({
    primaryCourseId: z.string().uuid(),
    copyCourseIds: z.array(z.string().uuid()).min(1).max(COURSE_MERGE_MAX_COPIES)
  })
  .refine((selection) => !selection.copyCourseIds.includes(selection.primaryCourseId), {
    message: 'The primary course cannot also be a copy',
    path: ['copyCourseIds']
  })
  .refine((selection) => new Set(selection.copyCourseIds).size === selection.copyCourseIds.length, {
    message: 'Each copy can be chosen once',
    path: ['copyCourseIds']
  });
export type TCourseMergeSelection = z.infer<typeof ZCourseMergeSelection>;

export const ZCourseMergeItemType = z.enum(['lesson', 'exercise']);
export type TCourseMergeItemType = z.infer<typeof ZCourseMergeItemType>;

/** How a copy without a cohort link joins the merged course: an existing cohort, or a new one by name. */
export const ZCourseMergeCopyCohort = z.union([
  z.object({ cohortId: z.string().uuid() }),
  z.object({ newCohortName: z.string().trim().min(1).max(200) })
]);
export type TCourseMergeCopyCohort = z.infer<typeof ZCourseMergeCopyCohort>;

export const ZCourseMergeCopyOptions = z.object({
  courseId: z.string().uuid(),
  cohort: ZCourseMergeCopyCohort.optional(),
  /** Adds the copy's students to the cohort roster when they are missing from it. */
  syncRoster: z.boolean().default(true)
});
export type TCourseMergeCopyOptions = z.infer<typeof ZCourseMergeCopyOptions>;

/** An item of one copy, or a primary item seen from one copy. */
export const ZCourseMergeItemRef = z.object({
  copyCourseId: z.string().uuid(),
  itemType: ZCourseMergeItemType,
  itemId: z.string().uuid()
});
export type TCourseMergeItemRef = z.infer<typeof ZCourseMergeItemRef>;

/** Choices the admin made in the wizard, on top of the selection. */
export const ZCourseMergeActions = z.object({
  /** Copy items with no match that move into the primary course instead of staying in the archived copy. */
  addToPrimary: z.array(ZCourseMergeItemRef).default([]),
  /** Primary items a copy never had, locked for that copy's cohort. `itemId` is the primary item. */
  lockForCohort: z.array(ZCourseMergeItemRef).default([]),
  /** Matches by similar title the admin rejected; the copy item is treated as only in the copy. */
  rejectMatches: z.array(ZCourseMergeItemRef).default([])
});
export type TCourseMergeActions = z.infer<typeof ZCourseMergeActions>;

export const ZCourseMergePlanRequest = z.object({
  selection: ZCourseMergeSelection,
  actions: ZCourseMergeActions.optional()
});
export type TCourseMergePlanRequest = z.infer<typeof ZCourseMergePlanRequest>;

export const ZStartCourseMerge = z.object({
  selection: ZCourseMergeSelection,
  actions: ZCourseMergeActions.default({ addToPrimary: [], lockForCohort: [], rejectMatches: [] }),
  copies: z.array(ZCourseMergeCopyOptions).default([]),
  /** Course name after the merge. Omit to keep the primary's title. */
  title: z.string().trim().min(1).max(255).optional()
});
export type TStartCourseMerge = z.infer<typeof ZStartCourseMerge>;

export const ZCourseMergeParam = z.object({
  mergeId: z.string().uuid()
});
export type TCourseMergeParam = z.infer<typeof ZCourseMergeParam>;
