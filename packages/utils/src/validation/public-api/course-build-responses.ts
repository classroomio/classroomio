import * as z from 'zod';

import {
  COURSE_BUILD_COURSE_BASES,
  COURSE_BUILD_COURSE_STATUSES,
  COURSE_BUILD_SOURCE_STATUSES,
  COURSE_BUILD_STAGES,
  COURSE_BUILD_STATUSES
} from '../../constants/course-build';

// Response shapes for OpenAPI docs only; handlers don't validate against them. Timestamps are Postgres text.
export const ZPublicApiCourseBuildSourceResponse = z.object({
  kind: z.string().describe('What the source is, such as docs, help-center or product-site.'),
  url: z.string().describe('Where the source was found.'),
  status: z.enum(COURSE_BUILD_SOURCE_STATUSES).describe('PENDING, READING, READ or FAILED.'),
  pagesRead: z.number().describe('Pages read from this source.'),
  outcome: z.string().nullable().describe('What reading it produced, or why it was skipped.')
});

export const ZPublicApiCourseBuildCourseResponse = z.object({
  id: z.string().uuid().describe('The build course record.'),
  title: z.string().describe('The course title the build planned.'),
  status: z.enum(COURSE_BUILD_COURSE_STATUSES).describe('PLANNED, WRITING, CHECKING, EXPORTING, READY or FAILED.'),
  sectionsWritten: z.number().describe('Sections written so far.'),
  sectionsTotal: z.number().describe('Sections the plan asked for.'),
  courseId: z.string().uuid().nullable().describe('The created course, null until the build exports it.'),
  basis: z
    .enum(COURSE_BUILD_COURSE_BASES)
    .describe('What the course was made from: documentation, product, topic or outline.')
});

export const ZPublicApiCourseBuildResponse = z.object({
  id: z.string().uuid().describe('The build.'),
  status: z.enum(COURSE_BUILD_STATUSES).describe('PENDING, RUNNING, COMPLETED, NOTHING_TO_BUILD, FAILED or CANCELED.'),
  stage: z.enum(COURSE_BUILD_STAGES).describe('How far the build got: queued through done.'),
  createdAt: z.string().describe('When the build started.'),
  finishedAt: z.string().nullable().describe('When the build ended, null while it is still running.'),
  gateReason: z.string().nullable().describe('Why nothing was built, when the site had too little to teach.'),
  sources: z.array(ZPublicApiCourseBuildSourceResponse).describe('The pages the build found.'),
  courses: z.array(ZPublicApiCourseBuildCourseResponse).describe('The courses the build planned and created.')
});

export const ZPublicApiRetryCourseBuildResponse = z.object({
  id: z.string().uuid().describe('The new build.')
});
