import { describe, expect, it } from 'vitest';

import type {
  addCoursesToPublicApiLearningPathService,
  addPublicApiLearningPathMembersService,
  createPublicApiLearningPathInviteLinkService,
  getLearningPathService,
  getPublicApiLearningPathAnalyticsService,
  getPublicApiLearningPathBulkEnrollmentService,
  getPublicApiLearningPathMemberService,
  listLearningPathsService,
  listPublicApiAvailablePathCoursesService,
  getPublicApiLearningPathCertificateDetailsService,
  listPublicApiLearningPathCertificatesService,
  reinstatePublicApiLearningPathCertificateService,
  listPublicApiLearningPathMembersService,
  removeCourseFromPublicApiPathService,
  removePublicApiLearningPathMemberService,
  reorderPublicApiPathCoursesService,
  updatePublicApiLearningPathMemberRoleService,
  updatePublicApiLearningPathService
} from '@api/services/v1/learning-paths';
import type { listEnrolledService } from '@api/services/v1/enrolled';
import {
  ZPublicApiAddPathMembersResponse,
  ZPublicApiAvailablePathCoursesResponse,
  ZPublicApiNullablePathInviteLinkResponse,
  ZPublicApiPathAnalyticsResponse,
  ZPublicApiPathBulkEnrollmentStatusResponse,
  ZPublicApiPathCertificateActionEnvelope,
  ZPublicApiPathCertificateDetailEnvelope,
  ZPublicApiPathCertificatesResponse,
  ZPublicApiPathInviteLinkResponse,
  ZPublicApiPathMemberDetailResponse,
  ZPublicApiPathMemberResponse,
  ZPublicApiEnrolledListResponse,
  ZPublicApiLearningPathDetailResponse,
  ZPublicApiLearningPathListResponse,
  ZPublicApiLearningPathResponse,
  ZPublicApiPathCourseLinkResponse,
  ZPublicApiPathCourseLinksResponse,
  ZPublicApiPathMembersResponse,
  ZPublicApiReorderPathCoursesResponse
} from '@cio/utils/validation/public-api';
import type { TLearningPath, TLearningPathMember } from '@cio/db/types';

/**
 * Every v1 learning-path / enrolled response schema must accept what the
 * route actually returns. Fixtures are typed with `satisfies` against each
 * service's real return type, so a service shape change fails the typecheck
 * and a schema that rejects the real shape fails here.
 */

type Result<TFn extends (...args: never[]) => unknown> = Awaited<ReturnType<TFn>>;

const PATH_ID = '22222222-2222-4222-8222-222222222222';
const ORG_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '44444444-4444-4444-8444-444444444444';
const AT = '2026-01-01T00:00:00.000Z';
const CERTIFICATE_ID = '66666666-6666-4666-8666-666666666666';

const PATH_ROW = {
  id: PATH_ID,
  publicId: 'AbC123Xy',
  organizationId: ORG_ID,
  name: 'Path One',
  slug: 'path-one',
  status: 'ACTIVE',
  description: 'Learn things',
  coverImage: null,
  isPublished: true,
  isPrivate: false,
  displayOrder: null,
  cost: 0,
  currency: 'USD',
  sequentialUnlock: true,
  selfEnrollment: true,
  certificate: {},
  welcomeEmailMessage: null,
  landingPage: {},
  courseOrderSetAt: null,
  createdByProfileId: null,
  createdAt: AT,
  updatedAt: AT
} satisfies TLearningPath;

const COURSE_LINK = {
  id: '33333333-3333-4333-8333-333333333333',
  learningPathId: PATH_ID,
  courseId: COURSE_ID,
  order: 0,
  addedAt: AT,
  removedAt: null
};

const PAGINATION = { page: 1, limit: 20, total: 1, totalPages: 1 };

const MEMBER_ROW = {
  id: '55555555-5555-4555-8555-555555555555',
  learningPathId: PATH_ID,
  profileId: '66666666-6666-4666-8666-666666666666',
  email: 'ada@test.dev',
  roleId: 3,
  enrolledAt: AT,
  startedAt: AT,
  completedAt: null,
  removedAt: null,
  status: 'IN_PROGRESS',
  progressPercent: 40,
  completedCourseCount: 1,
  currentCourseId: COURSE_ID,
  lastActivityAt: AT
} satisfies TLearningPathMember;

const MEMBER_WITH_PROFILE = {
  ...MEMBER_ROW,
  fullName: 'Ada Lovelace',
  avatarUrl: null,
  profileEmail: 'ada@test.dev',
  currentCourseTitle: 'First',
  currentCourseOrder: 1
};

describe('v1 learning-path responses match the routes', () => {
  it('create, update and delete return a plain path row', () => {
    const data = PATH_ROW satisfies Result<typeof updatePublicApiLearningPathService>;

    expect(ZPublicApiLearningPathResponse.parse({ success: true, data })).toBeTruthy();
  });

  it('list returns path rows with counts and pagination', () => {
    const result = {
      data: [
        { ...PATH_ROW, courseCount: 1, previewCourses: [], memberCount: 2, completionsCount: 1, completionRate: 50 }
      ],
      pagination: PAGINATION
    } satisfies Result<typeof listLearningPathsService>;

    expect(
      ZPublicApiLearningPathListResponse.parse({ success: true, data: result.data, pagination: result.pagination })
    ).toBeTruthy();
  });

  it('detail returns the path with ordered course ids and titled courses', () => {
    const course = {
      ...COURSE_LINK,
      title: 'First',
      slug: 'first',
      description: 'Course one',
      isPublished: true,
      isPrivate: false,
      cost: 0,
      currency: 'USD',
      coverImage: null,
      lessonsCount: 2,
      exercisesCount: 1
    };
    const data = {
      ...PATH_ROW,
      courseIds: [COURSE_ID],
      courses: [course],
      certificatesIssued: 3,
      totalStudents: 12
    } satisfies Partial<Result<typeof getLearningPathService>>;

    expect(ZPublicApiLearningPathDetailResponse.parse({ success: true, data })).toBeTruthy();
  });

  it('add courses returns untitled link rows', () => {
    const data = [COURSE_LINK] satisfies Result<typeof addCoursesToPublicApiLearningPathService>;

    expect(ZPublicApiPathCourseLinksResponse.parse({ success: true, data })).toBeTruthy();
  });

  it('remove course returns the soft-deleted link row', () => {
    const data = { ...COURSE_LINK, removedAt: AT } satisfies Result<typeof removeCourseFromPublicApiPathService>;

    expect(ZPublicApiPathCourseLinkResponse.parse({ success: true, data })).toBeTruthy();
  });

  it('reorder returns an acknowledgement', () => {
    const data = { reordered: true } satisfies Result<typeof reorderPublicApiPathCoursesService>;

    expect(ZPublicApiReorderPathCoursesResponse.parse({ success: true, data })).toBeTruthy();
  });

  it('members returns member rows with pagination and the unfiltered student total', () => {
    const result = {
      data: [MEMBER_WITH_PROFILE],
      pagination: PAGINATION,
      enrolledTotal: 1
    } satisfies Result<typeof listPublicApiLearningPathMembersService>;

    expect(ZPublicApiPathMembersResponse.parse({ success: true, ...result })).toBeTruthy();
  });

  it('member detail returns the member with per-course progress', () => {
    const data = {
      member: MEMBER_WITH_PROFILE,
      courses: [
        {
          learningPathCourseId: COURSE_LINK.id,
          courseId: COURSE_ID,
          title: 'First',
          order: 1,
          status: 'IN_PROGRESS' as const,
          progressPercent: 40,
          lessonsCompleted: 2,
          lessonsTotal: 5,
          exercisesCompleted: 0,
          exercisesTotal: 1,
          startedAt: AT,
          completedAt: null,
          updatedAt: AT
        }
      ]
    } satisfies Result<typeof getPublicApiLearningPathMemberService>;

    expect(ZPublicApiPathMemberDetailResponse.parse({ success: true, data })).toBeTruthy();
  });

  it('role change and removal return the member row', () => {
    const updated = MEMBER_ROW satisfies Result<typeof updatePublicApiLearningPathMemberRoleService>;
    const removed = { ...MEMBER_ROW, removedAt: AT } satisfies Result<typeof removePublicApiLearningPathMemberService>;

    expect(ZPublicApiPathMemberResponse.parse({ success: true, data: updated })).toBeTruthy();
    expect(ZPublicApiPathMemberResponse.parse({ success: true, data: removed })).toBeTruthy();
  });

  it('member add returns a completed result (201) or a queued job (202)', () => {
    const completed = {
      mode: 'completed' as const,
      members: [MEMBER_ROW],
      jobId: null,
      requested: 2,
      enrolled: 1,
      invited: 1,
      failed: [],
      skippedStaffInviteEmails: []
    } satisfies Result<typeof addPublicApiLearningPathMembersService>;
    const queued = {
      mode: 'queued' as const,
      members: [],
      jobId: 'job-1',
      requested: 60,
      enrolled: null,
      invited: null,
      failed: null,
      skippedStaffInviteEmails: null
    } satisfies Result<typeof addPublicApiLearningPathMembersService>;

    expect(ZPublicApiAddPathMembersResponse.parse({ success: true, data: completed })).toBeTruthy();
    expect(ZPublicApiAddPathMembersResponse.parse({ success: true, data: queued })).toBeTruthy();
  });

  it('bulk enrollment status returns the job with its summary', () => {
    const data = {
      job: {
        id: 'job-1',
        status: 'completed' as const,
        progressPercent: 100,
        createdAt: AT,
        updatedAt: AT,
        result: { requested: 60, enrolled: 58, invited: 1, failed: [{ key: 'x@test.dev', reason: 'STAFF_INVITE' }] },
        error: null
      },
      nextPollMs: 2000
    } satisfies Result<typeof getPublicApiLearningPathBulkEnrollmentService>;

    expect(ZPublicApiPathBulkEnrollmentStatusResponse.parse({ success: true, data })).toBeTruthy();
  });

  it('invite link endpoints return the link, or null before one exists', () => {
    const link = {
      id: '77777777-7777-4777-8777-777777777777',
      token: 'tok',
      inviteLink: 'https://app.test/invite/tok',
      isRevoked: false,
      joinCount: 0,
      lastUsedAt: null
    } satisfies Result<typeof createPublicApiLearningPathInviteLinkService>;

    expect(ZPublicApiPathInviteLinkResponse.parse({ success: true, data: link })).toBeTruthy();
    expect(ZPublicApiNullablePathInviteLinkResponse.parse({ success: true, data: null })).toBeTruthy();
  });

  it('analytics returns summary, funnel, stuck items and students', () => {
    const data = {
      summary: {
        enrolled: 10,
        pendingInvites: 1,
        newThisMonth: 2,
        tutorsCount: 1,
        activeLearners: 4,
        completionRate: 30,
        completedCount: 3,
        avgTimeToFinishDays: null
      },
      funnel: [
        {
          learningPathCourseId: COURSE_LINK.id,
          courseId: COURSE_ID,
          title: 'First',
          order: 1,
          completedCount: 3,
          inProgressCount: 4,
          droppedAfterPrevious: 0,
          completionRate: 30,
          certificatesAwarded: 3
        }
      ],
      stuckItems: [
        { itemType: 'lesson' as const, itemId: 'l-1', itemTitle: 'Intro', courseTitle: 'First', stuckCount: 2 }
      ],
      students: [MEMBER_WITH_PROFILE]
    } satisfies Result<typeof getPublicApiLearningPathAnalyticsService>;

    expect(ZPublicApiPathAnalyticsResponse.parse({ success: true, data })).toBeTruthy();
  });

  it('available courses and issued certificates are paged', () => {
    const courses = {
      items: [{ id: COURSE_ID, title: 'First', description: 'Course one', type: 'SELF_PACED' as const }],
      pagination: PAGINATION
    } satisfies Result<typeof listPublicApiAvailablePathCoursesService>;
    const certificates = {
      items: [
        {
          id: CERTIFICATE_ID,
          memberId: MEMBER_ROW.id,
          profileId: MEMBER_ROW.profileId,
          fullname: 'Ada Lovelace',
          email: 'ada@test.dev',
          certificateId: 'N-0001',
          verifyCode: 'ABCD-2345',
          verifyUrl: 'https://acme.test/verify?code=ABCD-2345',
          issuedAt: AT,
          expiresAt: null,
          revokedAt: null,
          status: 'valid' as const
        }
      ],
      pagination: PAGINATION
    } satisfies Result<typeof listPublicApiLearningPathCertificatesService>;

    expect(
      ZPublicApiAvailablePathCoursesResponse.parse({ success: true, data: courses.items, pagination: PAGINATION })
    ).toBeTruthy();
    expect(
      ZPublicApiPathCertificatesResponse.parse({ success: true, data: certificates.items, pagination: PAGINATION })
    ).toBeTruthy();
  });

  it('certificate details and actions match their response contracts', () => {
    const details = {
      id: CERTIFICATE_ID,
      certificateId: 'N-0001',
      learningPathId: PATH_ID,
      profileId: MEMBER_ROW.profileId,
      fullname: 'Ada Lovelace',
      email: 'ada@test.dev',
      verifyCode: 'ABCD-2345',
      verifyUrl: 'https://acme.test/verify?code=ABCD-2345',
      status: 'revoked' as const,
      issuedAt: AT,
      expiresAt: null,
      revokedAt: AT,
      metadata: { cohort: '2026' },
      events: [
        {
          action: 'revoked' as const,
          actorId: MEMBER_ROW.profileId,
          actorName: 'Ada Lovelace',
          reason: 'Issued by mistake',
          createdAt: AT
        }
      ]
    } satisfies Result<typeof getPublicApiLearningPathCertificateDetailsService>;
    const action = {
      certificateId: CERTIFICATE_ID,
      status: 'valid' as const,
      revokedAt: null,
      metadata: null
    } satisfies Result<typeof reinstatePublicApiLearningPathCertificateService>;

    expect(ZPublicApiPathCertificateDetailEnvelope.parse({ success: true, data: details })).toBeTruthy();
    expect(ZPublicApiPathCertificateActionEnvelope.parse({ success: true, data: action })).toBeTruthy();
  });

  it('enrolled returns kind-tagged items with pagination and counts', () => {
    const result = {
      data: [],
      pagination: PAGINATION,
      counts: { byStatus: { notStarted: 0, inProgress: 0 }, byKind: { course: 0, learningPath: 0 } }
    } satisfies Partial<Result<typeof listEnrolledService>>;

    expect(ZPublicApiEnrolledListResponse.parse({ success: true, ...result })).toBeTruthy();
  });
});
