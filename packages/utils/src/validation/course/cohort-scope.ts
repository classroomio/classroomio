import * as z from 'zod';

import { COURSE_DIRECT_COHORT_ID } from '../../constants/course-cohort';

/** A course view's cohort filter: one linked cohort's id, or `direct`. Omitted means every cohort. */
export const ZCourseCohortScope = z.union([z.string().uuid(), z.literal(COURSE_DIRECT_COHORT_ID)]);
export type TCourseCohortScope = z.infer<typeof ZCourseCohortScope>;

export const ZCourseCohortScopeQuery = z.object({
  cohortId: ZCourseCohortScope.optional()
});
export type TCourseCohortScopeQuery = z.infer<typeof ZCourseCohortScopeQuery>;

/** A course request's viewer context: a staff cohort filter, and a student's choice among their own enrollments. */
export const ZCourseViewerQuery = z.object({
  cohortId: ZCourseCohortScope.optional(),
  enrollment: z.string().uuid().optional()
});
export type TCourseViewerQuery = z.infer<typeof ZCourseViewerQuery>;
