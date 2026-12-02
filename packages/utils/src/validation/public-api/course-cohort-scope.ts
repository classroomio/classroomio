import * as z from 'zod';

import { ZCourseCohortScope } from '../course/cohort-scope';

export const ZPublicApiCourseCohortFilter = ZCourseCohortScope.optional().describe(
  "A cohort linked to the course, or 'direct' for people added outside any cohort. Omit for everyone."
);

export const ZPublicApiCourseEnrollmentCohort = ZCourseCohortScope.optional().describe(
  "Enroll students through this cohort (it must be linked to the course; they also join its roster), or 'direct'. Default: direct."
);

export const ZPublicApiCourseInviteCohort = z
  .uuid()
  .optional()
  .describe('Students who accept join this cohort (it must be linked to the course) instead of enrolling directly.');
