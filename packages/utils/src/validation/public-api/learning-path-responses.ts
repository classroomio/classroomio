import * as z from 'zod';

import { COURSE_TYPE_VALUES } from '../../constants/course-type';
import { CERTIFICATE_EVENT_ACTIONS } from '../../certificate/certificate-events';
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
    expiresAfterMonths: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe('Months after issuance before the certificate expires; null or absent means it never expires.'),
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
    courseCount: z.number().int().optional(),
    memberCount: z.number().int().optional().describe('Active student members.'),
    completionsCount: z.number().int().optional(),
    completionRate: z.number().optional(),
    createdAt: z.string().nullable(),
    updatedAt: z.string().nullable()
  })
  .passthrough();
export type TPublicApiLearningPath = z.infer<typeof ZPublicApiLearningPath>;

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
    lessonsCount: z.number().int().optional(),
    exercisesCount: z.number().int().optional()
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
    currentCourseOrder: z.number().int().nullable().optional()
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
  completedAt: z.string().nullable(),
  updatedAt: z.string().nullable()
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
    avgTimeToFinishDays: z.number().nullable()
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
          .describe('Valid path certificates the students hold; set on the last course only.')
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
  id: z
    .string()
    .uuid()
    .describe('The certificate id; pass it to the details, revoke, reinstate and metadata endpoints.'),
  memberId: z.string().uuid().describe('Pass it to the certificate download endpoint.'),
  profileId: z.string().uuid(),
  fullname: z.string().nullable(),
  email: z.string().nullable(),
  certificateId: z.string().describe('The id printed on the certificate.'),
  verifyCode: z.string().nullable().describe('The code printed next to the QR, formatted XXXX-XXXX.'),
  verifyUrl: z.string().nullable().describe('The public verification page for the code.'),
  issuedAt: z.string(),
  expiresAt: z.string().nullable().describe('When the certificate expires, null if it does not expire.'),
  revokedAt: z.string().nullable(),
  status: z.enum(['valid', 'expired', 'revoked']).describe('Derived at read time from revokedAt and expiresAt.')
});

export const ZPublicApiPathCertificateDetailResponse = z.object({
  id: z.string().uuid(),
  certificateId: z.string().describe('The id printed on the certificate.'),
  learningPathId: z.string().uuid(),
  profileId: z.string().uuid(),
  fullname: z.string().nullable(),
  email: z.string().nullable(),
  verifyCode: z.string().nullable(),
  verifyUrl: z.string().nullable(),
  status: z.enum(['valid', 'expired', 'revoked']),
  issuedAt: z.string(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  metadata: z.record(z.string(), z.string()).nullable(),
  events: z
    .array(
      z.object({
        action: z.enum(CERTIFICATE_EVENT_ACTIONS),
        actorId: z.string().nullable().describe('Who revoked or reinstated it, null if that profile was deleted.'),
        actorName: z.string().nullable(),
        reason: z.string().nullable().describe('The revocation reason; null for reinstatements.'),
        createdAt: z.string()
      })
    )
    .describe('Revoke and reinstate history, newest first.')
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
        name: z.string().optional()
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
export const ZPublicApiLearningPathDetailResponse = successWith(
  ZPublicApiLearningPath.extend({
    courseIds: z.array(z.string().uuid()).describe('Course ids in path order.'),
    courses: z.array(ZPublicApiPathCourse),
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
export const ZPublicApiPathCertificateDetailEnvelope = successWith(ZPublicApiPathCertificateDetailResponse);
export const ZPublicApiPathCertificateActionEnvelope = successWith(
  z.object({
    certificateId: z.string(),
    status: z.enum(['valid', 'expired', 'revoked']),
    revokedAt: z.string().nullable(),
    metadata: z.record(z.string(), z.string()).nullable()
  })
);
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
