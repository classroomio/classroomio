import * as z from 'zod';

import { ZPublicApiInviteLinkResponse } from './invite-link-responses';
import { LEARNING_PATH_DUE_KINDS, LEARNING_PATH_REQUIREMENT_KINDS } from '../../functions/learning-path-course-rules';

/**
 * Concrete public API response contracts for learning paths and enrollments.
 * Used with hono-openapi `resolver()` in describeRoute instead of bare
 * `{ type: 'object' }`, and snapshot-tested for stability.
 */

/** Declared once; every public list response reuses it. */
export const ZPublicApiPagination = z
  .object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int()
  })
  .passthrough();
export type TPublicApiPagination = z.infer<typeof ZPublicApiPagination>;

export const ZPublicApiLearningPath = z
  .object({
    id: z.string().uuid(),
    publicId: z.string(),
    organizationId: z.string().uuid(),
    name: z.string(),
    slug: z.string().nullable(),
    description: z.string(),
    coverImage: z.string().nullable(),
    isPublished: z.boolean(),
    cost: z.number(),
    currency: z.string(),
    sequentialUnlock: z.boolean(),
    selfEnrollment: z.boolean(),
    status: z.string(),
    coverImageAlt: z.string().nullable().describe('Alt text for the cover image'),
    isPrivate: z.boolean().describe('Hidden from the public catalog; reachable by invite link or staff only'),
    pausedAt: z.string().nullable().describe('When access was paused; null while learners can open the path'),
    showAuthors: z.boolean(),
    showDuration: z.boolean(),
    durationMinutesOverride: z.number().int().nullable(),
    reminderDaysBefore: z.array(z.number().int()).describe('Days before a due date when a reminder is sent'),
    overdueReminderEveryDays: z.number().int(),
    overdueReminderLimit: z.number().int(),
    courseCount: z.number().int().optional(),
    memberCount: z.number().int().optional(),
    completionsCount: z.number().int().optional(),
    completionRate: z.number().optional(),
    createdAt: z.string().nullable(),
    updatedAt: z.string().nullable()
  })
  .passthrough();
export type TPublicApiLearningPath = z.infer<typeof ZPublicApiLearningPath>;

export const ZPublicApiPathCourseRequirement = z
  .object({
    kind: z.enum(LEARNING_PATH_REQUIREMENT_KINDS),
    minProgressPercent: z.number().int().optional(),
    exerciseId: z.string().uuid().optional(),
    passThreshold: z.number().int().optional()
  })
  .describe('What counts as done for this course inside the path');

export const ZPublicApiPathCourse = z
  .object({
    id: z.string().uuid(),
    learningPathId: z.string().uuid(),
    courseId: z.string().uuid(),
    order: z.number().int(),
    title: z.string(),
    coverImage: z.string().nullable().optional().describe('The course banner image'),
    coverImageAlt: z.string().nullable().optional().describe('Alt text for the course banner; empty means decorative'),
    lessonsCount: z.number().int().optional(),
    exercisesCount: z.number().int().optional(),
    isActive: z.boolean().describe('False while the course is hidden from learners'),
    visibility: z
      .enum(['active', 'hidden', 'course_unpublished'])
      .describe(
        'active when learners see it; hidden by staff; or course_unpublished when the course itself is not published'
      ),
    learnerPosition: z.number().int().nullable().describe('1-based place among the courses learners see'),
    requirement: ZPublicApiPathCourseRequirement,
    requirementNeedsAttention: z
      .boolean()
      .describe('The required exercise is no longer in the course; course completion is used instead'),
    requiredExercise: z
      .object({ id: z.string().uuid(), title: z.string(), passThreshold: z.number().int().nullable() })
      .nullable(),
    dueKind: z.enum(LEARNING_PATH_DUE_KINDS),
    dueDate: z.string().nullable().describe('Set when dueKind is absolute'),
    dueDays: z.number().int().nullable().describe('Set when the due date is relative to enrolment or unlock'),
    estimatedMinutes: z.number().int().nullable().describe('Course duration set by staff; null when estimated')
  })
  .passthrough();
export type TPublicApiPathCourse = z.infer<typeof ZPublicApiPathCourse>;

/**
 * A path-course link row as written by add/remove course: the link itself,
 * without the joined course title that the path detail includes.
 */
export const ZPublicApiPathCourseLink = z
  .object({
    id: z.string().uuid(),
    learningPathId: z.string().uuid(),
    courseId: z.string().uuid(),
    order: z.number().int(),
    addedAt: z.string().nullable(),
    removedAt: z.string().nullable()
  })
  .passthrough();
export type TPublicApiPathCourseLink = z.infer<typeof ZPublicApiPathCourseLink>;

export const ZPublicApiMemberSource = z.object({
  source: z.enum(['DIRECT', 'INVITE_LINK', 'SELF_ENROLL', 'RULE']),
  ruleId: z.string().uuid().nullable(),
  ruleKind: z.enum(['COHORT', 'ALL_LEARNERS']).nullable(),
  cohortId: z.string().uuid().nullable(),
  cohortName: z.string().nullable()
});

export const ZPublicApiPathMember = z
  .object({
    id: z.string().uuid(),
    profileId: z.string().nullable(),
    email: z.string().nullable(),
    roleId: z.number().int(),
    status: z.string(),
    enrolledAt: z.string().nullable(),
    fullName: z.string().nullable().optional(),
    avatarUrl: z.string().nullable().optional(),
    profileEmail: z.string().nullable().optional(),
    nextDueAt: z
      .string()
      .nullable()
      .optional()
      .describe('Earliest due date among the courses this member has not finished'),
    sources: z.array(ZPublicApiMemberSource).describe('Every way this member is enrolled')
  })
  .passthrough();
export type TPublicApiPathMember = z.infer<typeof ZPublicApiPathMember>;

const ZPublicApiEnrolledCourseItem = z
  .object({
    kind: z.literal('course'),
    data: z
      .object({
        id: z.string(),
        title: z.string().optional()
      })
      .passthrough()
  })
  .passthrough();

const ZPublicApiEnrolledPathItem = z
  .object({
    kind: z.literal('learning_path'),
    data: z
      .object({
        id: z.string(),
        name: z.string().optional(),
        coverImageAlt: z
          .string()
          .nullable()
          .optional()
          .describe('Alt text for the cover image; empty means decorative'),
        isPaused: z.boolean().optional().describe('An admin paused the path; its courses cannot be opened through it'),
        nextDueAt: z
          .string()
          .nullable()
          .optional()
          .describe('Earliest due date among the courses the learner has not finished')
      })
      .passthrough()
  })
  .passthrough();

export const ZPublicApiEnrolledItem = z.discriminatedUnion('kind', [
  ZPublicApiEnrolledCourseItem,
  ZPublicApiEnrolledPathItem
]);
export type TPublicApiEnrolledItem = z.infer<typeof ZPublicApiEnrolledItem>;

export const ZPublicApiEnrolledCounts = z
  .object({
    byStatus: z.object({
      notStarted: z.number().int(),
      inProgress: z.number().int()
    }),
    byKind: z.object({
      course: z.number().int(),
      learningPath: z.number().int()
    })
  })
  .passthrough();
export type TPublicApiEnrolledCounts = z.infer<typeof ZPublicApiEnrolledCounts>;

/** Wraps a payload schema in the standard `{ success: true, data }` envelope. */
function successWith<TData extends z.ZodType>(data: TData) {
  return z.object({ success: z.literal(true), data }).passthrough();
}

/** Wraps an item schema in the standard paginated `{ success, data[], pagination }` envelope. */
function pagedList<TItem extends z.ZodType>(item: TItem) {
  return z
    .object({
      success: z.literal(true),
      data: z.array(item),
      pagination: ZPublicApiPagination
    })
    .passthrough();
}

export const ZPublicApiLearningPathResponse = successWith(ZPublicApiLearningPath);
export const ZPublicApiLearningPathListResponse = pagedList(ZPublicApiLearningPath);
export const ZPublicApiLearningPathTag = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  color: z.string().nullable(),
  groupId: z.string().uuid().nullable()
});

export const ZPublicApiLearningPathDetailResponse = successWith(
  ZPublicApiLearningPath.extend({
    courseIds: z.array(z.string().uuid()).describe('Courses learners see, in order'),
    courses: z
      .array(ZPublicApiPathCourse)
      .describe('Staff also get hidden and unpublished courses; members only get the ones they see'),
    tags: z.array(ZPublicApiLearningPathTag),
    durationMinutes: z.number().int().nullable().describe('The override when set, else the sum of course durations')
  }).passthrough()
);
export const ZPublicApiPathCourseResponse = successWith(ZPublicApiPathCourse);
export const ZPublicApiLearningPathTagsResponse = successWith(z.array(ZPublicApiLearningPathTag));

const ZPublicApiPathMemberCourse = z
  .object({
    learningPathCourseId: z.string().uuid(),
    courseId: z.string().uuid(),
    title: z.string(),
    order: z.number().int(),
    status: z.string(),
    progressPercent: z.number(),
    lessonsCompleted: z.number().int(),
    lessonsTotal: z.number().int(),
    exercisesCompleted: z.number().int(),
    exercisesTotal: z.number().int(),
    startedAt: z.string().nullable(),
    completedAt: z.string().nullable().describe('When the course requirement was met'),
    updatedAt: z.string().nullable(),
    dueAt: z.string().nullable(),
    unlockedAt: z.string().nullable()
  })
  .passthrough();

export const ZPublicApiPathMemberDetailResponse = successWith(
  z.object({ member: ZPublicApiPathMember, courses: z.array(ZPublicApiPathMemberCourse) })
);

export const ZPublicApiPathAnalyticsResponse = successWith(
  z
    .object({
      summary: z
        .object({
          enrolled: z.number().int(),
          pendingInvites: z.number().int(),
          newThisMonth: z.number().int(),
          tutorsCount: z.number().int(),
          activeLearners: z.number().int(),
          completionRate: z.number(),
          completedCount: z.number().int(),
          avgTimeToFinishDays: z.number().nullable(),
          overdueStudents: z.number().int().describe('Students with at least one course past its due date')
        })
        .passthrough(),
      funnel: z.array(
        z
          .object({
            learningPathCourseId: z.string().uuid(),
            courseId: z.string().uuid(),
            title: z.string(),
            order: z.number().int(),
            completedCount: z.number().int(),
            inProgressCount: z.number().int(),
            droppedAfterPrevious: z.number().int(),
            completionRate: z.number(),
            requirementKind: z.enum(LEARNING_PATH_REQUIREMENT_KINDS),
            overdueCount: z.number().int(),
            blockedCount: z
              .number()
              .int()
              .describe('Students who used every attempt on the required exercise without passing')
          })
          .passthrough()
      ),
      stuckItems: z.array(z.object({}).passthrough()),
      students: z.array(z.object({}).passthrough())
    })
    .passthrough()
);

export const ZPublicApiPathReportResponse = successWith(
  z.object({
    path: z.object({ id: z.string().uuid(), publicId: z.string(), name: z.string() }),
    rows: z.array(
      z.object({
        memberId: z.string().uuid(),
        profileId: z.string().uuid(),
        fullName: z.string().nullable(),
        email: z.string().nullable(),
        enrolledAt: z.string(),
        pathStatus: z.string(),
        pathCompletedAt: z.string().nullable(),
        courseId: z.string().uuid(),
        courseTitle: z.string(),
        coursePosition: z.number().int().nullable(),
        requirementKind: z.enum(LEARNING_PATH_REQUIREMENT_KINDS),
        courseStatus: z.string(),
        progressPercent: z.number(),
        completedAt: z.string().nullable(),
        dueAt: z.string().nullable(),
        isOverdue: z.boolean(),
        isBlocked: z.boolean(),
        sources: z.array(ZPublicApiMemberSource)
      })
    )
  })
);

export const ZPublicApiLearningPathEnrollmentRule = z.object({
  id: z.string().uuid(),
  learningPathId: z.string().uuid(),
  kind: z.enum(['COHORT', 'ALL_LEARNERS']),
  cohortId: z.string().uuid().nullable(),
  sendWelcomeEmail: z.boolean(),
  createdAt: z.string(),
  createdByProfileId: z.string().uuid().nullable()
});

export const ZPublicApiLearningPathEnrollmentRulesResponse = successWith(
  z.array(
    ZPublicApiLearningPathEnrollmentRule.extend({
      cohortName: z.string().nullable(),
      memberCount: z.number().int().describe('Members this group enrolled'),
      exclusiveMemberCount: z
        .number()
        .int()
        .describe('Members who would leave the path if the group were removed, because it is their only way in')
    })
  )
);
export const ZPublicApiLearningPathEnrollmentRuleResponse = successWith(
  ZPublicApiLearningPathEnrollmentRule.passthrough()
);
export const ZPublicApiPathMembersResponse = pagedList(ZPublicApiPathMember);
export const ZPublicApiLearningPathInviteLinkResponse = successWith(ZPublicApiInviteLinkResponse);
export const ZPublicApiNullableLearningPathInviteLinkResponse = successWith(ZPublicApiInviteLinkResponse.nullable());
export const ZPublicApiPathCourseLinksResponse = successWith(z.array(ZPublicApiPathCourseLink));
export const ZPublicApiPathCourseLinkResponse = successWith(ZPublicApiPathCourseLink);
export const ZPublicApiReorderPathCoursesResponse = successWith(z.object({ reordered: z.boolean() }).passthrough());
export const ZPublicApiEnrolledListResponse = z
  .object({
    success: z.literal(true),
    data: z.array(ZPublicApiEnrolledItem),
    pagination: ZPublicApiPagination,
    counts: ZPublicApiEnrolledCounts
  })
  .passthrough();
