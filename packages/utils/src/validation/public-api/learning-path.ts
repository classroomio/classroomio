import * as z from 'zod';

import { isAllowedHref } from '../shared';
import { ZLandingPage } from '../learning-path/landing-page';
import {
  ZAddLearningPathEnrollmentRule,
  ZUpdateLearningPath,
  ZUpdateLearningPathCourse
} from '../learning-path/learning-path';

const updatableSettings = ZUpdateLearningPath.shape;

export const ZPublicApiLearningPathsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional()
});
export type TPublicApiLearningPathsQuery = z.infer<typeof ZPublicApiLearningPathsQuery>;

export const ZPublicApiLearningPathParam = z.object({
  pathId: z.string().uuid()
});
export type TPublicApiLearningPathParam = z.infer<typeof ZPublicApiLearningPathParam>;

export const ZPublicApiCreateLearningPath = z.object({
  name: z.string().trim().min(1, 'Name is required').max(255),
  description: z.string().trim().min(1, 'Description is required').max(5000),
  cost: z.number().int().min(0).optional()
});
export type TPublicApiCreateLearningPath = z.infer<typeof ZPublicApiCreateLearningPath>;

export const ZPublicApiUpdateLearningPath = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().min(1).max(5000).optional(),
    cost: z.number().int().min(0).optional(),
    sequentialUnlock: z.boolean().optional(),
    selfEnrollment: z.boolean().optional(),
    isPublished: z.boolean().optional(),
    coverImage: z
      .string()
      .max(2048)
      .refine((value) => !value || isAllowedHref(value), {
        message: 'URL scheme not allowed'
      })
      .nullable()
      .optional(),
    landingPage: ZLandingPage.optional(),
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
        'When the path certificate is enabled, learners who finish a course inside this path get only the path certificate'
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

export const ZPublicApiPathMembersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  roleId: z.coerce.number().int().optional(),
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
  pathId: z.string().uuid(),
  courseId: z.string().uuid()
});
export type TPublicApiLearningPathCourseParam = z.infer<typeof ZPublicApiLearningPathCourseParam>;

export const ZPublicApiLearningPathMemberParam = z.object({
  pathId: z.string().uuid(),
  profileId: z.string().uuid()
});
export type TPublicApiLearningPathMemberParam = z.infer<typeof ZPublicApiLearningPathMemberParam>;

export const ZPublicApiUpdateLearningPathCourse = ZUpdateLearningPathCourse;
export type TPublicApiUpdateLearningPathCourse = z.infer<typeof ZPublicApiUpdateLearningPathCourse>;

export const ZPublicApiAddLearningPathEnrollmentRule = ZAddLearningPathEnrollmentRule;
export type TPublicApiAddLearningPathEnrollmentRule = z.infer<typeof ZPublicApiAddLearningPathEnrollmentRule>;

export const ZPublicApiLearningPathEnrollmentRuleParam = z.object({
  pathId: z.string().uuid(),
  ruleId: z.string().uuid()
});
export type TPublicApiLearningPathEnrollmentRuleParam = z.infer<typeof ZPublicApiLearningPathEnrollmentRuleParam>;

export const ZPublicApiSetLearningPathTags = z.object({
  tagIds: z.array(z.uuid()).max(100).describe('The full list of org tag ids; an empty list clears the tags')
});
export type TPublicApiSetLearningPathTags = z.infer<typeof ZPublicApiSetLearningPathTags>;

export const ZPublicApiSetLearningPathInviteLinkRevoked = z.object({
  isRevoked: z
    .boolean()
    .describe(
      'true disables the link. false re-enables a disabled link under a new URL, and the old URL stops working; an active link is returned unchanged.'
    )
});
export type TPublicApiSetLearningPathInviteLinkRevoked = z.infer<typeof ZPublicApiSetLearningPathInviteLinkRevoked>;
