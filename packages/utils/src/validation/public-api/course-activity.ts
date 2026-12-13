import * as z from 'zod';

import { ACTIVITY_KINDS } from '../../constants/activity';
import { SCORM_RESULTS_DIRECTIONS, SCORM_RESULTS_SORTS } from '../activity/report';
import { ZScormSettings } from '../activity/scorm';
import { ZPublicApiCourseParam } from './course';
import { ZPublicApiPaginationQuery } from './pagination';

export const ZPublicApiCourseActivityParam = ZPublicApiCourseParam.extend({
  activityId: z.string().uuid()
});
export type TPublicApiCourseActivityParam = z.infer<typeof ZPublicApiCourseActivityParam>;

export const ZPublicApiCourseActivityLearnerParam = ZPublicApiCourseActivityParam.extend({
  profileId: z.string().uuid().describe('Profile id of the learner, from the results list')
});
export type TPublicApiCourseActivityLearnerParam = z.infer<typeof ZPublicApiCourseActivityLearnerParam>;

export const ZPublicApiCreateCourseActivity = z.object({
  kind: z.enum(ACTIVITY_KINDS).describe('Only scorm is supported today.'),
  sectionId: z.string().uuid().optional().describe('Section to add the activity to. Default: the end of the course.'),
  title: z.string().max(256).optional().default('').describe('Activity title. Default: empty.')
});
export type TPublicApiCreateCourseActivity = z.infer<typeof ZPublicApiCreateCourseActivity>;

export const ZPublicApiUpdateCourseActivity = z
  .object({
    title: z.string().max(256).optional(),
    instructions: z.string().optional().describe('HTML shown to learners above the package; sanitized on save.'),
    isUnlocked: z.boolean().optional().describe('False hides the activity from learners until it is released.')
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide title, instructions or isUnlocked'
  })
  .describe('Send only the fields to change.');
export type TPublicApiUpdateCourseActivity = z.infer<typeof ZPublicApiUpdateCourseActivity>;

export const ZPublicApiUpdateCourseActivitySettings = ZScormSettings.describe(
  'Replaces every setting: a field left out returns to its default.'
);
export type TPublicApiUpdateCourseActivitySettings = z.infer<typeof ZPublicApiUpdateCourseActivitySettings>;

export const ZPublicApiAttachCourseActivityPackage = z.object({
  assetId: z
    .string()
    .uuid()
    .describe('Library package with a ready version, from GET /scorm-packages or after processing an upload.')
});
export type TPublicApiAttachCourseActivityPackage = z.infer<typeof ZPublicApiAttachCourseActivityPackage>;

export const ZPublicApiCourseActivityResultsQuery = ZPublicApiPaginationQuery.extend({
  sort: z.enum(SCORM_RESULTS_SORTS).default('last_launched').describe('Default: last_launched.'),
  direction: z.enum(SCORM_RESULTS_DIRECTIONS).default('desc').describe('Default: desc.')
});
export type TPublicApiCourseActivityResultsQuery = z.infer<typeof ZPublicApiCourseActivityResultsQuery>;

export const ZPublicApiCourseActivityResultsExportQuery = ZPublicApiCourseActivityResultsQuery.pick({
  sort: true,
  direction: true
});
export type TPublicApiCourseActivityResultsExportQuery = z.infer<typeof ZPublicApiCourseActivityResultsExportQuery>;
