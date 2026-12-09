import * as z from 'zod';

import { ROLE } from '@cio/utils/constants';

import { isAllowedHref } from '../shared';

import {
  LEARNING_PATH_DUE_KINDS,
  LEARNING_PATH_REQUIREMENT_KINDS,
  requirementNeedsExercise,
  requirementNeedsProgress,
  type TLearningPathCourseRequirement
} from '../../functions/learning-path-course-rules';

import { ZLearningPathCertificateConfig } from './certificate';
import { ZLandingPage } from './landing-page';

export const LEARNING_PATH_MEMBER_STATUS = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] as const;
export type TLearningPathMemberStatusValue = (typeof LEARNING_PATH_MEMBER_STATUS)[number];

export const LEARNING_PATH_COURSE_STATUS = ['LOCKED', 'NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] as const;
export type TLearningPathCourseStatusValue = (typeof LEARNING_PATH_COURSE_STATUS)[number];

/**
 * Server-side path-listing filters backing the URL-driven paths table.
 * The dashboard validates URL params against these constants and omits `all`
 * (the "no filter" sentinel, which never reaches the API).
 */
export const LEARNING_PATH_LIST_STATUS_FILTERS = ['published', 'unpublished', 'private'] as const;
export type TLearningPathListStatusFilter = (typeof LEARNING_PATH_LIST_STATUS_FILTERS)[number];

export const LEARNING_PATH_LIST_ENROLLMENT_FILTERS = ['none', '1-49', '50+'] as const;
export type TLearningPathListEnrollmentFilter = (typeof LEARNING_PATH_LIST_ENROLLMENT_FILTERS)[number];

export const LEARNING_PATH_LIST_COMPLETION_FILTERS = ['low', 'medium', 'high'] as const;
export type TLearningPathListCompletionFilter = (typeof LEARNING_PATH_LIST_COMPLETION_FILTERS)[number];

export const LEARNING_PATH_LIST_SORT_BY = ['date_created', 'last_updated_at', 'published', 'courses'] as const;
export type TLearningPathListSortBy = (typeof LEARNING_PATH_LIST_SORT_BY)[number];

export const LEARNING_PATH_LIST_SORT_ORDERS = ['asc', 'desc'] as const;
export type TLearningPathListSortOrder = (typeof LEARNING_PATH_LIST_SORT_ORDERS)[number];

export const ZCreateLearningPath = z.object({
  name: z.string().trim().min(1, 'Name is required').max(255),
  description: z.string().trim().min(1, 'Description is required').max(5000),
  organizationId: z.string().min(1)
});
export type TCreateLearningPath = z.infer<typeof ZCreateLearningPath>;
export type TCreateLearningPathInput = Omit<TCreateLearningPath, 'organizationId'>;

export const ZUpdateLearningPath = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  slug: z.string().min(1).max(255).optional(),
  description: z.string().trim().min(1).max(5000).optional(),
  coverImage: z
    .string()
    .max(2048)
    .refine((value) => !value || isAllowedHref(value), {
      message: 'URL scheme not allowed'
    })
    .nullable()
    .optional(),
  coverImageAlt: z.string().trim().max(300).nullable().optional(),
  welcomeEmailMessage: z.string().max(20000).nullish(),
  isPublished: z.boolean().optional(),
  isPrivate: z.boolean().optional(),
  isPaused: z.boolean().optional(),
  showAuthors: z.boolean().optional(),
  showDuration: z.boolean().optional(),
  durationMinutesOverride: z.number().int().min(1).max(100_000).nullable().optional(),
  reminderDaysBefore: z
    .array(z.number().int().min(1).max(365))
    .max(10)
    .transform((days) => [...new Set(days)].sort((left, right) => right - left))
    .optional(),
  overdueReminderEveryDays: z.number().int().min(1).max(90).optional(),
  overdueReminderLimit: z.number().int().min(0).max(52).optional(),
  cost: z.number().int().min(0).optional(),
  currency: z.enum(['NGN', 'USD']).optional(),
  sequentialUnlock: z.boolean().optional(),
  selfEnrollment: z.boolean().optional(),
  certificate: ZLearningPathCertificateConfig.optional(),
  landingPage: ZLandingPage.optional(),
  courseOrderSetAt: z.string().datetime().nullable().optional()
});
export type TUpdateLearningPath = z.infer<typeof ZUpdateLearningPath>;

/**
 * Path settings an automation key (MCP) may change: everything on the Settings page except
 * publishing and price, plus the certificate choice. The certificate choice is merged into the
 * stored certificate settings rather than replacing them.
 */
export const ZUpdateLearningPathSettings = ZUpdateLearningPath.pick({
  name: true,
  description: true,
  coverImage: true,
  coverImageAlt: true,
  sequentialUnlock: true,
  selfEnrollment: true,
  isPrivate: true,
  isPaused: true,
  showAuthors: true,
  showDuration: true,
  durationMinutesOverride: true,
  reminderDaysBefore: true,
  overdueReminderEveryDays: true,
  overdueReminderLimit: true
})
  .extend({ replacesCourseCertificates: z.boolean().optional() })
  .refine((data) => Object.values(data).some((value) => value !== undefined), { message: 'No fields to update' });
export type TUpdateLearningPathSettings = z.infer<typeof ZUpdateLearningPathSettings>;

export const ZAddLearningPathCourse = z
  .object({
    courseId: z.string().uuid().optional(),
    courseIds: z.array(z.string().uuid()).min(1).optional()
  })
  .refine((data) => Number(Boolean(data.courseId)) + Number(Boolean(data.courseIds?.length)) === 1, {
    message: 'Must provide exactly one of courseId or courseIds'
  });
export type TAddLearningPathCourse = z.infer<typeof ZAddLearningPathCourse>;

export const ZReorderLearningPathCourses = z.object({
  courseIds: z.array(z.string().uuid()).min(1)
});
export type TReorderLearningPathCourses = z.infer<typeof ZReorderLearningPathCourses>;

/**
 * A slot's completion requirement. Fields a kind does not use are dropped, so the stored value only
 * holds what the admin chose.
 */
export const ZLearningPathCourseRequirement = z
  .object({
    kind: z.enum(LEARNING_PATH_REQUIREMENT_KINDS),
    minProgressPercent: z.number().int().min(1).max(100).optional(),
    exerciseId: z.string().uuid().optional(),
    passThreshold: z.number().int().min(1).max(100).optional()
  })
  .superRefine((requirement, ctx) => {
    if (requirementNeedsProgress(requirement.kind) && requirement.minProgressPercent == null) {
      ctx.addIssue({ code: 'custom', path: ['minProgressPercent'], message: 'minProgressPercent is required' });
    }

    if (requirementNeedsExercise(requirement.kind) && !requirement.exerciseId) {
      ctx.addIssue({ code: 'custom', path: ['exerciseId'], message: 'exerciseId is required' });
    }
  })
  .transform((requirement): TLearningPathCourseRequirement => {
    const needsProgress = requirementNeedsProgress(requirement.kind);
    const needsExercise = requirementNeedsExercise(requirement.kind);

    return {
      kind: requirement.kind,
      ...(needsProgress ? { minProgressPercent: requirement.minProgressPercent } : {}),
      ...(needsExercise ? { exerciseId: requirement.exerciseId } : {}),
      ...(needsExercise && requirement.passThreshold != null ? { passThreshold: requirement.passThreshold } : {})
    };
  });

/**
 * Per-course settings inside one path: requirement, due date and whether learners see it. A due
 * date or day count is only accepted together with the `dueKind` that uses it.
 */
export const ZUpdateLearningPathCourse = z
  .object({
    requirement: ZLearningPathCourseRequirement.optional(),
    isActive: z.boolean().optional(),
    dueKind: z.enum(LEARNING_PATH_DUE_KINDS).optional(),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
    dueDays: z.number().int().min(1).max(3650).nullable().optional()
  })
  .superRefine((data, ctx) => {
    if (Object.values(data).every((value) => value === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'No fields to update' });
    }

    if ((data.dueDate !== undefined || data.dueDays !== undefined) && !data.dueKind) {
      ctx.addIssue({ code: 'custom', path: ['dueKind'], message: 'dueKind is required with dueDate or dueDays' });
    }

    if (data.dueKind === 'absolute' && !data.dueDate) {
      ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'dueDate is required for an absolute due date' });
    }

    if ((data.dueKind === 'relative_to_enrolment' || data.dueKind === 'relative_to_unlock') && !data.dueDays) {
      ctx.addIssue({ code: 'custom', path: ['dueDays'], message: 'dueDays is required for a relative due date' });
    }
  });
export type TUpdateLearningPathCourse = z.infer<typeof ZUpdateLearningPathCourse>;
export type TUpdateLearningPathCourseInput = z.input<typeof ZUpdateLearningPathCourse>;

export const ZEnrollInLearningPath = z.object({}).optional();
export type TEnrollInLearningPath = z.infer<typeof ZEnrollInLearningPath>;

export const ZPathMembersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']).optional(),
  roleId: z.coerce.number().int().optional(),
  search: z.string().optional(),
  /** Only members with a course past its due date. */
  overdue: z.stringbool().optional(),
  source: z.enum(['DIRECT', 'INVITE_LINK', 'SELF_ENROLL', 'RULE']).optional(),
  ruleId: z.string().uuid().optional()
});
export type TPathMembersQuery = z.infer<typeof ZPathMembersQuery>;

/**
 * Member adds above this size run on the queue instead of in the request.
 * Mirrors `AUDIENCE_BULK_SYNC_MAX` for audience lifecycle actions.
 */
export const LEARNING_PATH_BULK_SYNC_MAX = 50;

export const ZGetLearningPathsQuery = z.object({
  organizationId: z.string().uuid(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  status: z.enum(LEARNING_PATH_LIST_STATUS_FILTERS).optional(),
  enrollment: z.enum(LEARNING_PATH_LIST_ENROLLMENT_FILTERS).optional(),
  completion: z.enum(LEARNING_PATH_LIST_COMPLETION_FILTERS).optional(),
  sort: z.enum(LEARNING_PATH_LIST_SORT_BY).optional(),
  order: z.enum(LEARNING_PATH_LIST_SORT_ORDERS).optional()
});
export type TGetLearningPathsQuery = z.infer<typeof ZGetLearningPathsQuery>;

export const ZAddLearningPathMembers = z.object({
  members: z
    .array(
      z.object({
        profileId: z.string().uuid().optional(),
        email: z.string().email().optional(),
        roleId: z.union([z.literal(ROLE.STUDENT), z.literal(ROLE.TUTOR)], {
          error: 'roleId must be STUDENT or TUTOR'
        })
      })
    )
    .min(1)
    .refine((members) => members.every((member) => Boolean(member.profileId) || Boolean(member.email)), {
      message: 'Each member must provide a profileId or email'
    }),
  sendEmail: z.boolean().optional().default(true)
});
export type TAddLearningPathMembers = z.infer<typeof ZAddLearningPathMembers>;
/** Payload as received (pre-default); the service treats a missing flag as send. */
export type TAddLearningPathMembersInput = z.input<typeof ZAddLearningPathMembers>;

export const ZPublicLearningPathQuery = z.object({
  organizationId: z.string().uuid()
});
export type TPublicLearningPathQuery = z.infer<typeof ZPublicLearningPathQuery>;

export const ZPublicLearningPathsQuery = z.object({
  organizationId: z.string().uuid(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  /** Comma-separated tag slugs; a path matches when it carries any of them. */
  tags: z.string().trim().optional()
});
export type TPublicLearningPathsQuery = z.infer<typeof ZPublicLearningPathsQuery>;

/** Most learning paths an organization landing page shows, and so the most that can be featured. */
export const FEATURED_LEARNING_PATH_LIMIT = 4;

export const ZLearningPathReorder = z.object({
  learningPaths: z
    .array(
      z.object({
        id: z.string().uuid(),
        order: z.number().int().min(0)
      })
    )
    .max(FEATURED_LEARNING_PATH_LIMIT)
    .superRefine((learningPaths, ctx) => {
      const uniqueIds = new Set(learningPaths.map((path) => path.id));
      if (uniqueIds.size !== learningPaths.length) {
        ctx.addIssue({ code: 'custom', path: ['learningPaths'], message: 'Learning path ids must be unique' });
      }

      const actualOrders = learningPaths.map((path) => path.order).sort((a, b) => a - b);
      if (actualOrders.some((order, index) => order !== index)) {
        ctx.addIssue({
          code: 'custom',
          path: ['learningPaths'],
          message: 'Orders must form a contiguous sequence starting at 0'
        });
      }
    })
});
export type TLearningPathReorder = z.infer<typeof ZLearningPathReorder>;

export const ZVerifyLearningPathCertificateParam = z.object({
  certificateId: z.string().min(1)
});
export type TVerifyLearningPathCertificateParam = z.infer<typeof ZVerifyLearningPathCertificateParam>;

/**
 * A learning path reference: UUID primary key or 8-character public ID.
 * Rejects strings with URL-significant characters (`/`, `?`, `#`, …) so an
 * ID can never escape its path segment.
 */
export const ZLearningPathIdentifier = z.union([z.string().uuid(), z.string().regex(/^[0-9A-Za-z]{8}$/)]);
export type TLearningPathIdentifier = z.infer<typeof ZLearningPathIdentifier>;

export const ZLearningPathIdParam = z.object({
  pathId: ZLearningPathIdentifier
});
export type TLearningPathIdParam = z.infer<typeof ZLearningPathIdParam>;

export const ZLearningPathCourseParam = z.object({
  pathId: ZLearningPathIdentifier,
  courseId: z.string().uuid()
});
export type TLearningPathCourseParam = z.infer<typeof ZLearningPathCourseParam>;

export const ZLearningPathMemberParam = z.object({
  pathId: ZLearningPathIdentifier,
  memberId: z.string().uuid()
});
export type TLearningPathMemberParam = z.infer<typeof ZLearningPathMemberParam>;

export const ZUpdateLearningPathMemberRole = z.object({
  roleId: z.union([z.literal(ROLE.STUDENT), z.literal(ROLE.TUTOR)], {
    error: 'roleId must be STUDENT or TUTOR'
  })
});
export type TUpdateLearningPathMemberRole = z.infer<typeof ZUpdateLearningPathMemberRole>;

export const ZLearningPathCertificateDownloadRequest = z.object({
  studentName: z.string().max(255).optional(),
  studentId: z.string().max(255).optional(),
  issuedAt: z.string().optional(),
  /** When true, skips the completion check (path team previewing their own design). */
  previewMode: z.boolean().optional()
});
export type TLearningPathCertificateDownloadRequest = z.infer<typeof ZLearningPathCertificateDownloadRequest>;

export const LEARNING_PATH_ENROLLMENT_RULE_KINDS = ['COHORT', 'ALL_LEARNERS'] as const;
export type TLearningPathEnrollmentRuleKindValue = (typeof LEARNING_PATH_ENROLLMENT_RULE_KINDS)[number];

/**
 * Enrols a group in a path: a cohort (current and future students) or every student of the org.
 * Welcome emails default on for a cohort and off for all learners.
 */
export const ZAddLearningPathEnrollmentRule = z
  .object({
    kind: z
      .enum(LEARNING_PATH_ENROLLMENT_RULE_KINDS)
      .describe('COHORT enrols a cohort and keeps it in sync; ALL_LEARNERS enrols every student in the org'),
    cohortId: z.string().uuid().optional().describe('Required for COHORT, not allowed for ALL_LEARNERS'),
    sendWelcomeEmail: z
      .boolean()
      .optional()
      .describe('Email people when the group enrols them; defaults to true for a cohort and false for all learners')
  })
  .superRefine((rule, ctx) => {
    if (rule.kind === 'COHORT' && !rule.cohortId) {
      ctx.addIssue({ code: 'custom', path: ['cohortId'], message: 'cohortId is required for a cohort' });
    }

    if (rule.kind === 'ALL_LEARNERS' && rule.cohortId) {
      ctx.addIssue({ code: 'custom', path: ['cohortId'], message: 'cohortId is only allowed for a cohort' });
    }
  });
export type TAddLearningPathEnrollmentRule = z.infer<typeof ZAddLearningPathEnrollmentRule>;

export const ZLearningPathEnrollmentRuleParam = z.object({
  pathId: ZLearningPathIdentifier,
  ruleId: z.string().uuid()
});
export type TLearningPathEnrollmentRuleParam = z.infer<typeof ZLearningPathEnrollmentRuleParam>;

export const ZSetLearningPathTags = z.object({
  tagIds: z.array(z.uuid()).max(100)
});
export type TSetLearningPathTags = z.infer<typeof ZSetLearningPathTags>;
