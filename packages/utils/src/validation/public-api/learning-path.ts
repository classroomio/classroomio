import * as z from 'zod';

import { ROLE } from '@cio/utils/constants';

import { isAllowedHref } from '../shared';
import { ZLandingPage } from '../learning-path/landing-page';
import { ZHeroVideoInput } from '../media/hero-video';
import { ZLearningPathCertificateConfig } from '../learning-path/certificate';
import {
  LEARNING_PATH_BULK_SYNC_MAX,
  LEARNING_PATH_LIST_COMPLETION_FILTERS,
  LEARNING_PATH_LIST_ENROLLMENT_FILTERS,
  LEARNING_PATH_LIST_SORT_BY,
  LEARNING_PATH_LIST_SORT_ORDERS,
  LEARNING_PATH_LIST_STATUS_FILTERS,
  LEARNING_PATH_MEMBER_STATUS,
  ZAddLearningPathEnrollmentRule,
  ZLearningPathIdentifier,
  ZUpdateLearningPath,
  ZUpdateLearningPathCourse
} from '../learning-path/learning-path';
import { AUDIENCE_IMPORT_MAX_ROWS } from '../organization/audience-import';
import { ZPublicApiCertificateFileFormat } from './course-certificate';
import { ZPublicApiPaginationQuery } from './pagination';

export const PUBLIC_API_LEARNING_PATH_MEMBERS_MAX = AUDIENCE_IMPORT_MAX_ROWS;

const updatableSettings = ZUpdateLearningPath.shape;

export const ZPublicApiLearningPathId = ZLearningPathIdentifier.describe(
  'The path UUID, or the 8-character id in its dashboard URL.'
);

const ZPublicApiPathMemberRole = z
  .union([z.literal(ROLE.TUTOR), z.literal(ROLE.STUDENT)])
  .describe('2 = tutor, 3 = student');

export const ZPublicApiLearningPathsQuery = ZPublicApiPaginationQuery.extend({
  search: z.string().trim().optional().describe('Matches the path name or description.'),
  status: z
    .enum(LEARNING_PATH_LIST_STATUS_FILTERS)
    .optional()
    .describe(
      'published or unpublished filters by publish state; private returns only private paths, published or not.'
    ),
  enrollment: z
    .enum(LEARNING_PATH_LIST_ENROLLMENT_FILTERS)
    .optional()
    .describe('Filters by how many students the path has: none, 1-49 or 50+.'),
  completion: z
    .enum(LEARNING_PATH_LIST_COMPLETION_FILTERS)
    .optional()
    .describe('Filters by completion rate: low is under 25%, medium 25-75%, high over 75%.'),
  sort: z.enum(LEARNING_PATH_LIST_SORT_BY).optional().describe('Default: date_created.'),
  order: z.enum(LEARNING_PATH_LIST_SORT_ORDERS).optional().describe('Default: desc.')
});
export type TPublicApiLearningPathsQuery = z.infer<typeof ZPublicApiLearningPathsQuery>;

export const ZPublicApiLearningPathParam = z.object({
  pathId: ZPublicApiLearningPathId
});
export type TPublicApiLearningPathParam = z.infer<typeof ZPublicApiLearningPathParam>;

export const ZPublicApiCreateLearningPath = z.object({
  name: z.string().trim().min(1, 'Name is required').max(255),
  description: z.string().trim().min(1, 'Description is required').max(5000),
  cost: z.number().int().min(0).optional()
});
export type TPublicApiCreateLearningPath = z.infer<typeof ZPublicApiCreateLearningPath>;

export const ZPublicApiLearningPathSlug = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'Use lowercase letters, digits and single hyphens' })
  .describe('Lowercase letters, digits and single hyphens. Unique across every path; a taken slug returns 409.');

export const ZPublicApiUpdateLearningPath = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    slug: ZPublicApiLearningPathSlug.optional(),
    description: z.string().trim().min(1).max(5000).optional(),
    cost: z.number().int().min(0).optional(),
    currency: z.enum(['NGN', 'USD']).optional(),
    sequentialUnlock: z.boolean().optional(),
    selfEnrollment: z
      .boolean()
      .optional()
      .describe('true is rejected while the path is private or includes a private course.'),
    isPublished: z
      .boolean()
      .optional()
      .describe(
        'Adds a missing slug. If newly published, course:write also publishes courses you manage, except templates, compliance with no deadline, paid with no link.'
      ),
    isPrivate: z
      .boolean()
      .optional()
      .describe(
        'true hides the path from the catalog, landing page and Explore, drops its public page and turns self-enrollment off. false does not turn it back on.'
      ),
    coverImage: z
      .string()
      .max(2048)
      .refine((value) => !value || isAllowedHref(value), {
        message: 'URL scheme not allowed'
      })
      .nullable()
      .optional(),
    welcomeEmailMessage: z
      .string()
      .max(20000)
      .nullable()
      .optional()
      .describe('HTML for the email students get when they join; null clears it. Unsafe markup is removed on save.'),
    certificate: ZLearningPathCertificateConfig.optional().describe(
      'Replaces the stored certificate settings whole. Needs a plan with certificates.'
    ),
    landingPage: ZLandingPage.optional().describe(
      'Replaces the stored landing page whole. Leaving out heroVideo keeps the current hero video.'
    ),
    heroVideo: ZHeroVideoInput.optional().describe(
      'Hero video: { "url": "https://..." } for a video link, { "assetId": "<uuid>" } for a media library video, or null to remove it'
    ),
    coverImageAlt: updatableSettings.coverImageAlt.describe('Alt text for the cover image; null clears it'),
    isPrivate: updatableSettings.isPrivate.describe(
      'Hide the path from the public catalog; learners join only through an invite link or staff'
    ),
    isPaused: updatableSettings.isPaused.describe(
      'Pause access: members keep their progress but cannot open the path or its courses until it is resumed'
    ),
    showAuthors: updatableSettings.showAuthors.describe('Show each course author to learners'),
    showDuration: updatableSettings.showDuration.describe('Show the path and course durations to learners'),
    durationMinutesOverride: updatableSettings.durationMinutesOverride.describe(
      'Total path duration in minutes shown instead of the sum of course durations; null uses the sum'
    ),
    reminderDaysBefore: updatableSettings.reminderDaysBefore.describe(
      'Days before a course due date when a reminder email is sent, e.g. [7, 1]; an empty list sends none'
    ),
    overdueReminderEveryDays: updatableSettings.overdueReminderEveryDays.describe(
      'Days between reminder emails once a course is overdue'
    ),
    overdueReminderLimit: updatableSettings.overdueReminderLimit.describe(
      'How many overdue reminders are sent per course; 0 sends none'
    ),
    replacesCourseCertificates: z
      .boolean()
      .optional()
      .describe(
        'When the path certificate is enabled, learners who finish a course inside this path get only the path certificate. Kept when certificate is replaced without it.'
      )
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'No fields to update'
  });
export type TPublicApiUpdateLearningPath = z.infer<typeof ZPublicApiUpdateLearningPath>;

export const ZPublicApiAddLearningPathCourses = z.object({
  courseIds: z.array(z.string().uuid()).min(1)
});
export type TPublicApiAddLearningPathCourses = z.infer<typeof ZPublicApiAddLearningPathCourses>;

export const ZPublicApiAvailablePathCoursesQuery = z.object({
  search: z.string().trim().max(200).optional().describe('Matches the course title or description.'),
  page: z.coerce.number().int().min(1).default(1).describe('Page number, starting at 1. Default: 1.'),
  limit: z.coerce.number().int().min(1).max(50).default(20).describe('Items per page, 1-50. Default: 20.')
});
export type TPublicApiAvailablePathCoursesQuery = z.infer<typeof ZPublicApiAvailablePathCoursesQuery>;

export const ZPublicApiPathMembersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional().describe('Matches name or email.'),
  roleId: z.coerce.number().int().optional().describe('2 = tutor, 3 = student'),
  status: z.enum(LEARNING_PATH_MEMBER_STATUS).optional(),
  overdue: z.stringbool().optional().describe('true returns only members with a course past its due date'),
  source: z
    .enum(['DIRECT', 'INVITE_LINK', 'SELF_ENROLL', 'RULE'])
    .optional()
    .describe('Only members enrolled this way; RULE means through an enrolled group'),
  ruleId: z.string().uuid().optional().describe('Only members enrolled through this group')
});
export type TPublicApiPathMembersQuery = z.infer<typeof ZPublicApiPathMembersQuery>;

export const ZPublicApiReorderPathCourses = z.object({
  courseIds: z.array(z.string().uuid()).min(1)
});
export type TPublicApiReorderPathCourses = z.infer<typeof ZPublicApiReorderPathCourses>;

export const ZPublicApiLearningPathCourseParam = z.object({
  pathId: ZPublicApiLearningPathId,
  courseId: z.string().uuid()
});
export type TPublicApiLearningPathCourseParam = z.infer<typeof ZPublicApiLearningPathCourseParam>;

export const ZPublicApiLearningPathMemberParam = z.object({
  pathId: ZPublicApiLearningPathId,
  memberId: z.string().uuid().describe('The member id from the path members list, not the profile id.')
});
export type TPublicApiLearningPathMemberParam = z.infer<typeof ZPublicApiLearningPathMemberParam>;

export const ZPublicApiAddLearningPathMembers = z.object({
  members: z
    .array(
      z.object({
        profileId: z.string().uuid().optional(),
        email: z
          .string()
          .email()
          .optional()
          .describe(
            'Enrolls the student account with this email, or invites the address if there is none. Give tutors by profileId.'
          ),
        roleId: ZPublicApiPathMemberRole
      })
    )
    .min(1)
    .max(PUBLIC_API_LEARNING_PATH_MEMBERS_MAX)
    .refine((members) => members.every((member) => Boolean(member.profileId) || Boolean(member.email)), {
      message: 'Each member must provide a profileId or email'
    })
    .describe(
      `Up to ${PUBLIC_API_LEARNING_PATH_MEMBERS_MAX} people, each by profileId or email. More than ${LEARNING_PATH_BULK_SYNC_MAX} are queued and return 202.`
    ),
  sendEmail: z.boolean().optional().default(true).describe('Send welcome and invite emails. Default: true.')
});
export type TPublicApiAddLearningPathMembers = z.infer<typeof ZPublicApiAddLearningPathMembers>;

export const ZPublicApiUpdateLearningPathMemberRole = z.object({
  roleId: ZPublicApiPathMemberRole
});
export type TPublicApiUpdateLearningPathMemberRole = z.infer<typeof ZPublicApiUpdateLearningPathMemberRole>;

export const ZPublicApiLearningPathBulkEnrollmentParam = z.object({
  pathId: ZPublicApiLearningPathId,
  jobId: z.string().min(1).max(255).describe('The jobId a queued member add returned.')
});
export type TPublicApiLearningPathBulkEnrollmentParam = z.infer<typeof ZPublicApiLearningPathBulkEnrollmentParam>;

export const ZPublicApiLearningPathBulkEnrollmentQuery = z.object({
  pollCount: z.coerce
    .number()
    .int()
    .min(0)
    .default(0)
    .describe('How many times you have polled so far; it only tunes nextPollMs. Default: 0.')
});
export type TPublicApiLearningPathBulkEnrollmentQuery = z.infer<typeof ZPublicApiLearningPathBulkEnrollmentQuery>;

export const ZPublicApiSetLearningPathInviteLinkRevoked = z.object({
  isRevoked: z
    .boolean()
    .describe(
      'true disables the link. false re-enables a disabled link under a new URL, and the old URL stops working; an active link is returned unchanged.'
    )
});
export type TPublicApiSetLearningPathInviteLinkRevoked = z.infer<typeof ZPublicApiSetLearningPathInviteLinkRevoked>;

export const ZPublicApiListLearningPathCertificatesQuery = ZPublicApiPaginationQuery.extend({
  search: z.string().trim().max(200).optional().describe('Matches name or email.')
});
export type TPublicApiListLearningPathCertificatesQuery = z.infer<typeof ZPublicApiListLearningPathCertificatesQuery>;

export const ZPublicApiDownloadLearningPathCertificateQuery = z.object({
  format: ZPublicApiCertificateFileFormat.default('pdf').describe('pdf or png. Default: pdf.')
});
export type TPublicApiDownloadLearningPathCertificateQuery = z.infer<
  typeof ZPublicApiDownloadLearningPathCertificateQuery
>;

export const ZPublicApiUpdateLearningPathCourse = ZUpdateLearningPathCourse;
export type TPublicApiUpdateLearningPathCourse = z.infer<typeof ZPublicApiUpdateLearningPathCourse>;

export const ZPublicApiAddLearningPathEnrollmentRule = ZAddLearningPathEnrollmentRule;
export type TPublicApiAddLearningPathEnrollmentRule = z.infer<typeof ZPublicApiAddLearningPathEnrollmentRule>;

export const ZPublicApiLearningPathEnrollmentRuleParam = z.object({
  pathId: ZPublicApiLearningPathId,
  ruleId: z.string().uuid()
});
export type TPublicApiLearningPathEnrollmentRuleParam = z.infer<typeof ZPublicApiLearningPathEnrollmentRuleParam>;

export const ZPublicApiSetLearningPathTags = z.object({
  tagIds: z.array(z.uuid()).max(100).describe('The full list of org tag ids; an empty list clears the tags')
});
export type TPublicApiSetLearningPathTags = z.infer<typeof ZPublicApiSetLearningPathTags>;
