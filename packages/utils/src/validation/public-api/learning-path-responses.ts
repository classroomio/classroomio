import * as z from 'zod';

import { COURSE_TYPE_VALUES } from '../../constants/course-type';
import { LEARNING_PATH_DUE_KINDS, LEARNING_PATH_REQUIREMENT_KINDS } from '../../functions/learning-path-course-rules';
import { LEARNING_PATH_COURSE_STATUS, LEARNING_PATH_MEMBER_STATUS } from '../learning-path/learning-path';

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

const ZPublicApiLearningPathCertificate = z
  .object({
    isDownloadable: z.boolean().optional(),
    theme: z.string().optional(),
    design: z.record(z.string(), z.unknown()).optional().describe('Template, accent color, signatories and id format.'),
    emailMessage: z.string().nullable().optional()
  })
  .passthrough();

export const ZPublicApiLearningPath = z
  .object({
    id: z.string().uuid(),
    publicId: z.string().describe('The 8-character id in the dashboard URL; accepted wherever pathId is.'),
    organizationId: z.string().uuid(),
    name: z.string(),
    slug: z.string().nullable(),
    description: z.string(),
    coverImage: z.string().nullable(),
    isPublished: z.boolean(),
    isPrivate: z
      .boolean()
      .describe(
        'Hidden from the landing page, catalog and Explore, with no public page, even when published. Self-enrollment is off. Still listed for the path team.'
      ),
    cost: z.number(),
    currency: z.string(),
    sequentialUnlock: z.boolean(),
    selfEnrollment: z.boolean(),
    status: z.string(),
    certificate: ZPublicApiLearningPathCertificate.nullable().optional(),
    welcomeEmailMessage: z.string().nullable().optional(),
    displayOrder: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe(
        'Position among the featured learning paths on the landing page and public catalog, from 0; null when not featured.'
      ),
    landingPage: z
      .record(z.string(), z.unknown())
      .nullable()
      .optional()
      .describe('The landing page copy, in the shape PATCH accepts.'),
    createdByProfileId: z.string().nullable().optional(),
    coverImageAlt: z.string().nullable().describe('Alt text for the cover image'),
    pausedAt: z.string().nullable().describe('When access was paused; null while learners can open the path'),
    showAuthors: z.boolean(),
    showDuration: z.boolean(),
    durationMinutesOverride: z.number().int().nullable(),
    reminderDaysBefore: z.array(z.number().int()).describe('Days before a due date when a reminder is sent'),
    overdueReminderEveryDays: z.number().int(),
    overdueReminderLimit: z.number().int(),
    courseCount: z.number().int().optional(),
    memberCount: z.number().int().optional().describe('Active student members.'),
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
    slug: z.string().nullable().optional(),
    isPublished: z
      .boolean()
      .optional()
      .describe('Whether the course is published; students cannot take it until it is.'),
    isPrivate: z
      .boolean()
      .optional()
      .describe(
        "Whether the course is private: the path's members still take it, but public path pages and listings leave it out."
      ),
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

export const ZPublicApiAvailablePathCourse = z.object({
  id: z.string().uuid(),
  title: z.string(),
  description: z.string(),
  type: z.enum(COURSE_TYPE_VALUES).nullable()
});
export type TPublicApiAvailablePathCourse = z.infer<typeof ZPublicApiAvailablePathCourse>;

export const ZPublicApiPathCourseExerciseOption = z.object({
  id: z.string().uuid(),
  title: z.string()
});
export type TPublicApiPathCourseExerciseOption = z.infer<typeof ZPublicApiPathCourseExerciseOption>;

export const ZPublicApiMemberSource = z.object({
  source: z.enum(['DIRECT', 'INVITE_LINK', 'SELF_ENROLL', 'RULE']),
  ruleId: z.string().uuid().nullable(),
  ruleKind: z.enum(['COHORT', 'ALL_LEARNERS']).nullable(),
  cohortId: z.string().uuid().nullable(),
  cohortName: z.string().nullable()
});

export const ZPublicApiPathMember = z
  .object({
    id: z.string().uuid().describe('The member id that the member routes take.'),
    learningPathId: z.string().uuid().optional(),
    profileId: z.string().nullable(),
    email: z.string().nullable(),
    roleId: z.number().int().describe('2 = tutor, 3 = student'),
    status: z.enum(LEARNING_PATH_MEMBER_STATUS),
    progressPercent: z.number().optional(),
    completedCourseCount: z.number().int().optional(),
    currentCourseId: z.string().nullable().optional(),
    enrolledAt: z.string().nullable(),
    startedAt: z.string().nullable().optional(),
    completedAt: z.string().nullable().optional(),
    lastActivityAt: z.string().nullable().optional(),
    removedAt: z.string().nullable().optional().describe('Set on a removed member; listed members always have null.'),
    fullName: z.string().nullable().optional(),
    avatarUrl: z.string().nullable().optional(),
    profileEmail: z.string().nullable().optional(),
    currentCourseTitle: z.string().nullable().optional(),
    currentCourseOrder: z.number().int().nullable().optional(),
    nextDueAt: z
      .string()
      .nullable()
      .optional()
      .describe('Earliest due date among the courses this member has not finished'),
    sources: z
      .array(ZPublicApiMemberSource)
      .optional()
      .describe('Every way this member is enrolled; returned by the member list and detail')
  })
  .passthrough();
export type TPublicApiPathMember = z.infer<typeof ZPublicApiPathMember>;

export const ZPublicApiPathMemberCourseProgress = z.object({
  learningPathCourseId: z.string().uuid(),
  courseId: z.string().uuid(),
  title: z.string(),
  order: z.number().int(),
  status: z.enum(LEARNING_PATH_COURSE_STATUS),
  progressPercent: z.number(),
  lessonsCompleted: z.number().int(),
  lessonsTotal: z.number().int(),
  exercisesCompleted: z.number().int(),
  exercisesTotal: z.number().int(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable().describe('When the course requirement in this path was met'),
  updatedAt: z.string().nullable(),
  dueAt: z.string().nullable().optional().describe('When this course is due for the member; null without a due date'),
  unlockedAt: z.string().nullable().optional()
});

export const ZPublicApiPathMemberDetail = z.object({
  member: ZPublicApiPathMember,
  courses: z.array(ZPublicApiPathMemberCourseProgress).describe('Progress in each course of the path, in path order.')
});

const ZPublicApiPathMemberAddFailure = z.object({
  key: z
    .string()
    .describe("The person's profileId when known, including one matched from their email; otherwise their email."),
  reason: z.string().describe('A code such as TUTOR_REQUIRES_ACCOUNT, QUOTA_EXCEEDED or STAFF_INVITE.')
});

export const ZPublicApiAddPathMembers = z.object({
  mode: z
    .enum(['completed', 'queued'])
    .describe('"completed" when the add ran in the request (201); "queued" when it was queued (202).'),
  requested: z.number().int(),
  members: z
    .array(ZPublicApiPathMember)
    .describe('Memberships created or restored. Empty when the add was queued or ran as a bulk batch.'),
  jobId: z
    .string()
    .nullable()
    .describe('Poll GET /learning-paths/{pathId}/bulk-enrollment/{jobId} with it. Null unless the add was queued.'),
  enrolled: z.number().int().nullable().describe('Null when the add was queued or the count was not reported.'),
  invited: z
    .number()
    .int()
    .nullable()
    .describe('Emails with no account, sent an invite to join the path. Null when not reported.'),
  failed: z.array(ZPublicApiPathMemberAddFailure).nullable().describe('Null when the add was queued.'),
  skippedStaffInviteEmails: z
    .array(z.string())
    .nullable()
    .describe(
      'Emails a pending team invite already covers. An add of more than 50 lists them in failed as STAFF_INVITE. Null when not reported.'
    )
});
export type TPublicApiAddPathMembers = z.infer<typeof ZPublicApiAddPathMembers>;

export const ZPublicApiPathBulkEnrollmentStatus = z.object({
  job: z.object({
    id: z.string(),
    status: z.enum(['queued', 'running', 'completed', 'failed', 'canceled']),
    progressPercent: z.number().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    result: z
      .object({
        requested: z.number().int(),
        enrolled: z.number().int(),
        invited: z.number().int(),
        failed: z.array(ZPublicApiPathMemberAddFailure)
      })
      .nullable()
      .describe('The add summary once the job completes; null before then.'),
    error: z.object({ code: z.string(), message: z.string() }).nullable()
  }),
  nextPollMs: z.number().int().describe('Suggested wait before the next poll, in milliseconds.')
});
export type TPublicApiPathBulkEnrollmentStatus = z.infer<typeof ZPublicApiPathBulkEnrollmentStatus>;

export const ZPublicApiPathInviteLink = z.object({
  id: z.string().uuid(),
  token: z.string(),
  inviteLink: z.string().describe('Full join URL to share with students'),
  isRevoked: z.boolean(),
  joinCount: z.number().int(),
  lastUsedAt: z.string().nullable()
});

export const ZPublicApiPathAnalytics = z.object({
  summary: z.object({
    enrolled: z
      .number()
      .int()
      .describe('Student members, leaving out people whose organization membership is archived.'),
    pendingInvites: z.number().int().describe('Invited learners who have not joined; left out of every rate.'),
    newThisMonth: z.number().int(),
    tutorsCount: z.number().int(),
    activeLearners: z
      .number()
      .int()
      .describe(
        "Students who completed a lesson, submitted an exercise or worked in a SCORM activity in one of the path's published courses in the last 14 days."
      ),
    completionRate: z.number().describe('Percent of students who completed the path.'),
    completedCount: z.number().int(),
    avgTimeToFinishDays: z.number().nullable(),
    overdueStudents: z.number().int().describe('Students with at least one unfinished course past its due date')
  }),
  funnel: z
    .array(
      z.object({
        learningPathCourseId: z.string().uuid(),
        courseId: z.string().uuid(),
        title: z.string(),
        order: z.number().int(),
        completedCount: z.number().int(),
        inProgressCount: z.number().int(),
        droppedAfterPrevious: z
          .number()
          .int()
          .describe('Students who completed the previous course but have not started this one.'),
        completionRate: z.number(),
        certificatesAwarded: z
          .number()
          .int()
          .optional()
          .describe('Valid path certificates the students hold; set on the last course only.'),
        requirementKind: z.enum(LEARNING_PATH_REQUIREMENT_KINDS),
        overdueCount: z.number().int().describe('Students with this course unfinished and past its due date'),
        blockedCount: z
          .number()
          .int()
          .describe('Students who used every attempt on the required exercise without passing')
      })
    )
    .describe(
      'One row per published course, in path order; counts leave out people whose organization membership is archived.'
    ),
  stuckItems: z
    .array(
      z.object({
        itemType: z.enum(['lesson', 'exercise']),
        itemId: z.string(),
        itemTitle: z.string(),
        courseTitle: z.string(),
        stuckCount: z.number().int()
      })
    )
    .describe(
      'Up to 10 required lessons or exercises holding up students who have not finished the path and made no progress in that course for 14 days or more.'
    ),
  students: z
    .array(ZPublicApiPathMember)
    .describe(
      'Every member not removed from the path, tutors (roleId 2) included; people whose organization membership is archived are left out.'
    )
});

export const ZPublicApiPathCertificateListItem = z.object({
  memberId: z.string().uuid().describe('Pass it to the certificate download endpoint.'),
  profileId: z.string().uuid(),
  fullname: z.string().nullable(),
  email: z.string().nullable(),
  certificateId: z.string().describe('The id printed on the certificate and used by its public verify page.'),
  issuedAt: z.string(),
  status: z.enum(['valid', 'revoked'])
});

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

export const ZPublicApiLearningPathTag = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  color: z.string().nullable(),
  groupId: z.string().uuid().nullable()
});

export const ZPublicApiLearningPathResponse = successWith(ZPublicApiLearningPath);
export const ZPublicApiLearningPathListResponse = pagedList(ZPublicApiLearningPath);
export const ZPublicApiLearningPathDetailResponse = successWith(
  ZPublicApiLearningPath.extend({
    courseIds: z.array(z.string().uuid()).describe('Ids of the courses learners see, in path order.'),
    courses: z
      .array(ZPublicApiPathCourse)
      .describe('Staff also get hidden and unpublished courses; members only get the ones they see'),
    tags: z.array(ZPublicApiLearningPathTag),
    durationMinutes: z.number().int().nullable().describe('The override when set, else the sum of course durations'),
    certificatesIssued: z.number().int().describe('0 unless the key creator is an org admin or a tutor on the path.'),
    totalStudents: z.number().int()
  }).passthrough()
);
export const ZPublicApiPathMembersResponse = pagedList(ZPublicApiPathMember).extend({
  enrolledTotal: z.number().int().describe('Active student members, ignoring the search and filters.')
});
export const ZPublicApiPathMemberResponse = successWith(ZPublicApiPathMember);
export const ZPublicApiPathMemberDetailResponse = successWith(ZPublicApiPathMemberDetail);
export const ZPublicApiAddPathMembersResponse = successWith(ZPublicApiAddPathMembers);
export const ZPublicApiPathBulkEnrollmentStatusResponse = successWith(ZPublicApiPathBulkEnrollmentStatus);
export const ZPublicApiPathInviteLinkResponse = successWith(ZPublicApiPathInviteLink);
export const ZPublicApiNullablePathInviteLinkResponse = successWith(ZPublicApiPathInviteLink.nullable());
export const ZPublicApiPathAnalyticsResponse = successWith(ZPublicApiPathAnalytics);
export const ZPublicApiAvailablePathCoursesResponse = pagedList(ZPublicApiAvailablePathCourse);
export const ZPublicApiPathCertificatesResponse = pagedList(ZPublicApiPathCertificateListItem);
export const ZPublicApiPathCourseLinksResponse = successWith(z.array(ZPublicApiPathCourseLink));
export const ZPublicApiPathCourseExercisesResponse = successWith(z.array(ZPublicApiPathCourseExerciseOption));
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
export const ZPublicApiPathCourseResponse = successWith(ZPublicApiPathCourse);
export const ZPublicApiLearningPathTagsResponse = successWith(z.array(ZPublicApiLearningPathTag));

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
