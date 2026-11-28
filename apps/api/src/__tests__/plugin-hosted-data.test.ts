import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  authorizePluginRequest: vi.fn(),
  assertCourseMemberOrOrgAdmin: vi.fn(),
  assertCourseTeamMemberOrOrgAdmin: vi.fn(),
  assertEnrolledStudentContentAccess: vi.fn(),
  sanitizeHtml: vi.fn((html: string) => html.replace(/<script[\s\S]*?<\/script>/gi, '')),
  getCourseById: vi.fn(),
  getCourseWithOrgData: vi.fn(),
  getPluginAnalyticsSummary: vi.fn(),
  getPluginCohortById: vi.fn(),
  getPluginCohortMembersList: vi.fn(),
  getPluginCohortsList: vi.fn(),
  getPluginCoursesList: vi.fn(),
  getPluginCourseEnrollmentsList: vi.fn(),
  getPluginGradeBySubmissionId: vi.fn(),
  getPluginGradesList: vi.fn(),
  getPluginIssuedCertificatesList: vi.fn(),
  getPluginLessonAccessContext: vi.fn(),
  getPluginLessonContent: vi.fn(),
  getPluginOrganizationMembers: vi.fn(),
  getPluginSubmissionById: vi.fn(),
  getPluginSubmissionsList: vi.fn(),
  getLessonCompletionService: vi.fn(),
  upsertLessonCompletionService: vi.fn(),
  evaluateCourseCertification: vi.fn(),
  updateCourse: vi.fn(),
  recordPluginAuditEvent: vi.fn()
}));

vi.mock('@api/services/plugin/authorization', () => ({ authorizePluginRequest: mocks.authorizePluginRequest }));
vi.mock('@api/services/v1/shared', () => ({
  assertCourseMemberOrOrgAdmin: mocks.assertCourseMemberOrOrgAdmin,
  assertCourseTeamMemberOrOrgAdmin: mocks.assertCourseTeamMemberOrOrgAdmin
}));
vi.mock('@api/services/course/access', () => ({
  assertEnrolledStudentContentAccess: mocks.assertEnrolledStudentContentAccess
}));
vi.mock('@cio/core/utils/sanitize-html', () => ({ sanitizeHtml: mocks.sanitizeHtml }));
vi.mock('@api/services/lesson', () => ({
  getLessonCompletionService: mocks.getLessonCompletionService,
  upsertLessonCompletionService: mocks.upsertLessonCompletionService
}));
vi.mock('@api/services/course/completion', () => ({ evaluateCourseCertification: mocks.evaluateCourseCertification }));
vi.mock('@cio/db/queries', () => ({
  getCourseById: mocks.getCourseById,
  getCourseProgress: vi.fn(),
  getCourseWithOrgData: mocks.getCourseWithOrgData,
  getOrganizationById: vi.fn(),
  getPluginAnalyticsSummary: mocks.getPluginAnalyticsSummary,
  getPluginCohortById: mocks.getPluginCohortById,
  getPluginCohortMembersList: mocks.getPluginCohortMembersList,
  getPluginCohortsList: mocks.getPluginCohortsList,
  getPluginCourseById: vi.fn(),
  getPluginCourseEnrollmentsList: mocks.getPluginCourseEnrollmentsList,
  getPluginCoursesList: mocks.getPluginCoursesList,
  getPluginCourseStructure: vi.fn(),
  getPluginExerciseById: vi.fn(),
  getPluginExercisesList: vi.fn(),
  getPluginGradeBySubmissionId: mocks.getPluginGradeBySubmissionId,
  getPluginGradesList: mocks.getPluginGradesList,
  getPluginIssuedCertificateById: vi.fn(),
  getPluginIssuedCertificatesList: mocks.getPluginIssuedCertificatesList,
  getPluginLessonAccessContext: mocks.getPluginLessonAccessContext,
  getPluginLessonById: vi.fn(),
  getPluginLessonContent: mocks.getPluginLessonContent,
  getPluginLessonsByCourseId: vi.fn(),
  getPluginOrganizationMembers: mocks.getPluginOrganizationMembers,
  getPluginSubmissionById: mocks.getPluginSubmissionById,
  getPluginSubmissionsList: mocks.getPluginSubmissionsList,
  getProfileById: vi.fn(),
  recordPluginAuditEvent: mocks.recordPluginAuditEvent,
  updateCourse: mocks.updateCourse
}));

import {
  applyHostedCertificateTemplate,
  getHostedAnalyticsSummary,
  getHostedCohort,
  getHostedGrade,
  getHostedInstallationSettings,
  getHostedLessonContent,
  getHostedSubmission,
  listHostedCertificates,
  listHostedCohortMembers,
  listHostedCohorts,
  listHostedCourseEnrollments,
  listHostedCourses,
  listHostedGrades,
  listHostedOrganizationMembers,
  listHostedSubmissions,
  setHostedLessonProgress
} from '@api/services/plugin/hosted-data';

describe('Hosted Plugin Data Service Hardening', () => {
  const installationId = '11111111-1111-4111-8111-111111111111';
  const organizationId = '22222222-2222-4222-8222-222222222222';
  const actorId = '33333333-3333-4333-8333-333333333333';
  const courseId = '44444444-4444-4444-8444-444444444444';
  const lessonId = '55555555-5555-4555-8555-555555555555';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizePluginRequest.mockResolvedValue({
      installation: { id: installationId, pluginId: 'com.classroomio.test', settings: { theme: 'compact' } },
      organizationRole: 'student'
    });
  });

  it('returns installation settings via getHostedInstallationSettings', async () => {
    const result = await getHostedInstallationSettings(installationId, organizationId, actorId);
    expect(result).toEqual({ settings: { theme: 'compact' } });
  });

  it('strips undeclared fields from listHostedCourses', async () => {
    mocks.getPluginCoursesList.mockResolvedValueOnce({
      items: [
        {
          id: courseId,
          title: 'Intro',
          slug: 'intro',
          description: null,
          imageUrl: null,
          type: 'SELF_PACED',
          status: 'ACTIVE',
          visibility: 'public',
          published: true,
          publishedAt: null,
          sessionTimezone: null,
          certificateDeadline: null,
          completedAt: '2026-01-01T00:00:00.000Z',
          instructor: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z'
        }
      ],
      nextCursor: null
    });

    const result = await listHostedCourses(installationId, organizationId, actorId, {});
    expect(result.items[0]).not.toHaveProperty('completedAt');
  });

  it('enforces progression lock and sanitizes HTML in getHostedLessonContent for students', async () => {
    mocks.getPluginLessonAccessContext.mockResolvedValueOnce({ courseId });
    mocks.assertEnrolledStudentContentAccess.mockRejectedValueOnce(new AppError('Lesson is locked', 'FORBIDDEN', 403));

    await expect(getHostedLessonContent(installationId, organizationId, actorId, lessonId)).rejects.toMatchObject({
      statusCode: 403
    });

    mocks.getPluginLessonAccessContext.mockResolvedValueOnce({ courseId });
    mocks.assertEnrolledStudentContentAccess.mockResolvedValueOnce(undefined);
    mocks.getPluginLessonContent.mockResolvedValueOnce({
      id: lessonId,
      courseId,
      title: 'Lesson 1',
      order: 1,
      content: '<p>Hello world</p><script>alert(1)</script>',
      attachments: [],
      updatedAt: '2026-01-01T00:00:00.000Z'
    });

    const lesson = await getHostedLessonContent(installationId, organizationId, actorId, lessonId);
    expect(lesson.content).toBe('<p>Hello world</p>');
  });

  it('scopes issued certificates to tutor courses instead of organization-wide reads', async () => {
    mocks.authorizePluginRequest.mockResolvedValueOnce({
      installation: { id: installationId, pluginId: 'com.classroomio.test', settings: {} },
      organizationRole: 'tutor'
    });
    mocks.getPluginIssuedCertificatesList.mockResolvedValueOnce({ items: [], nextCursor: null });

    await listHostedCertificates(installationId, organizationId, actorId, {});
    expect(mocks.getPluginIssuedCertificatesList).toHaveBeenCalledWith(organizationId, undefined, actorId, 'tutor', {});
  });

  it('requires course team membership or org admin to apply certificate templates', async () => {
    mocks.authorizePluginRequest.mockResolvedValueOnce({
      installation: { id: installationId, pluginId: 'com.classroomio.certificate-studio', settings: {} },
      organizationRole: 'tutor'
    });
    mocks.getCourseWithOrgData.mockResolvedValueOnce({ orgId: organizationId });
    mocks.assertCourseTeamMemberOrOrgAdmin.mockRejectedValueOnce(new AppError('Forbidden', 'FORBIDDEN', 403));

    await expect(
      applyHostedCertificateTemplate({
        installationId,
        organizationId,
        actorId,
        courseId,
        externalTemplateId: 'classic',
        externalTemplateVersion: 1,
        name: 'Classic',
        design: {}
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('rejects progress writes that target a different lesson than the host lesson slot', async () => {
    await expect(
      setHostedLessonProgress(installationId, organizationId, actorId, lessonId, true, {
        surface: 'lesson.after',
        resourceType: 'lesson',
        resourceId: '66666666-6666-4666-8666-666666666666'
      })
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 });
  });

  it('requires admin or tutor role for organization members and rejects unexpected extra fields', async () => {
    mocks.authorizePluginRequest.mockImplementationOnce(async ({ allowedRoles }: { allowedRoles?: string[] }) => {
      if (allowedRoles && !allowedRoles.includes('student')) {
        throw new AppError('Forbidden', 'FORBIDDEN', 403);
      }
      return { installation: { id: installationId }, organizationRole: 'student' };
    });

    await expect(listHostedOrganizationMembers(installationId, organizationId, actorId, {})).rejects.toMatchObject({
      statusCode: 403
    });

    mocks.authorizePluginRequest.mockResolvedValueOnce({
      installation: { id: installationId, pluginId: 'com.classroomio.test', settings: {} },
      organizationRole: 'admin'
    });
    mocks.getPluginOrganizationMembers.mockResolvedValueOnce({
      items: [
        {
          id: actorId,
          profileId: actorId,
          displayName: 'Ada Lovelace',
          avatarUrl: null,
          role: 'admin',
          status: 'ACTIVE',
          lastActiveAt: null,
          joinedAt: '2026-01-01T00:00:00.000Z',
          email: 'ada@example.com'
        }
      ],
      nextCursor: null
    });

    await expect(listHostedOrganizationMembers(installationId, organizationId, actorId, {})).rejects.toThrow();
  });

  it('scopes course enrollments to self for students and requires course team access for tutors', async () => {
    mocks.getCourseWithOrgData.mockResolvedValue({ orgId: organizationId });
    mocks.assertCourseMemberOrOrgAdmin.mockResolvedValueOnce(undefined);
    mocks.getPluginCourseEnrollmentsList.mockResolvedValueOnce({
      items: [
        {
          id: '77777777-7777-4777-8777-777777777777',
          courseId,
          profileId: actorId,
          displayName: 'Student One',
          avatarUrl: null,
          role: 'student',
          status: 'active',
          enrolledAt: '2026-01-01T00:00:00.000Z',
          completedAt: null
        }
      ],
      nextCursor: null
    });

    const studentEnrollments = await listHostedCourseEnrollments(installationId, organizationId, actorId, courseId, {});
    expect(mocks.getPluginCourseEnrollmentsList).toHaveBeenCalledWith(organizationId, courseId, actorId, false, {});
    expect(studentEnrollments.items).toHaveLength(1);

    mocks.authorizePluginRequest.mockResolvedValueOnce({
      installation: { id: installationId, pluginId: 'com.classroomio.test', settings: {} },
      organizationRole: 'tutor'
    });
    mocks.assertCourseTeamMemberOrOrgAdmin.mockRejectedValueOnce(new AppError('Forbidden', 'FORBIDDEN', 403));

    await expect(
      listHostedCourseEnrollments(installationId, organizationId, actorId, courseId, {})
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('scopes submissions and grades by organization role', async () => {
    const submissionId = '88888888-8888-4888-8888-888888888888';
    const exerciseId = '99999999-9999-4999-8999-999999999999';
    mocks.getPluginSubmissionsList.mockResolvedValueOnce({
      items: [
        {
          id: submissionId,
          courseId,
          exerciseId,
          profileId: actorId,
          legacyStatusId: 3,
          gradingState: 'completed',
          overallStatus: 'graded',
          total: 10,
          feedback: null,
          submittedAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z'
        }
      ],
      nextCursor: null
    });
    const submissions = await listHostedSubmissions(installationId, organizationId, actorId, {});
    expect(mocks.getPluginSubmissionsList).toHaveBeenCalledWith(organizationId, actorId, 'self', {});
    expect(submissions.items[0]).not.toHaveProperty('legacyStatusId');

    mocks.authorizePluginRequest.mockResolvedValueOnce({
      installation: { id: installationId, pluginId: 'com.classroomio.test', settings: {} },
      organizationRole: 'tutor'
    });
    mocks.getCourseWithOrgData.mockResolvedValueOnce({ orgId: organizationId });
    mocks.assertCourseTeamMemberOrOrgAdmin.mockResolvedValueOnce(undefined);
    mocks.getPluginGradesList.mockResolvedValueOnce({
      items: [
        {
          submissionId,
          courseId,
          exerciseId,
          profileId: actorId,
          total: 10,
          maxPoints: 10,
          gradingState: 'completed',
          overallStatus: 'graded',
          gradedAt: '2026-01-01T00:00:00.000Z',
          questionScores: [{ questionId: lessonId, points: 10, maxPoints: 10 }]
        }
      ],
      nextCursor: null
    });

    const grades = await listHostedGrades(installationId, organizationId, actorId, { courseId });
    expect(mocks.assertCourseTeamMemberOrOrgAdmin).toHaveBeenCalledWith(courseId, actorId);
    expect(mocks.getPluginGradesList).toHaveBeenCalledWith(organizationId, actorId, 'tutor', { courseId });
    expect(grades.items[0].total).toBe(10);

    mocks.getPluginSubmissionById.mockResolvedValueOnce(null);
    await expect(getHostedSubmission(installationId, organizationId, actorId, submissionId)).rejects.toMatchObject({
      statusCode: 404
    });

    mocks.getPluginGradeBySubmissionId.mockResolvedValueOnce(null);
    await expect(getHostedGrade(installationId, organizationId, actorId, submissionId)).rejects.toMatchObject({
      statusCode: 404
    });
  });

  it('scopes cohorts and cohort membership for learners and enforces analytics summary boundaries', async () => {
    const cohortId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    mocks.getPluginCohortsList.mockResolvedValueOnce({ items: [], nextCursor: null });
    await listHostedCohorts(installationId, organizationId, actorId, {});
    expect(mocks.getPluginCohortsList).toHaveBeenCalledWith(organizationId, actorId, false, {});

    mocks.getPluginCohortById.mockResolvedValueOnce(null);
    await expect(getHostedCohort(installationId, organizationId, actorId, cohortId)).rejects.toMatchObject({
      statusCode: 404
    });

    mocks.getPluginCohortMembersList.mockResolvedValueOnce(null);
    await expect(listHostedCohortMembers(installationId, organizationId, actorId, cohortId, {})).rejects.toMatchObject({
      statusCode: 404
    });

    mocks.authorizePluginRequest.mockResolvedValueOnce({
      installation: { id: installationId, pluginId: 'com.classroomio.test', settings: {} },
      organizationRole: 'tutor'
    });
    await expect(getHostedAnalyticsSummary(installationId, organizationId, actorId, {})).rejects.toMatchObject({
      statusCode: 403
    });

    mocks.authorizePluginRequest.mockResolvedValueOnce({
      installation: { id: installationId, pluginId: 'com.classroomio.test', settings: {} },
      organizationRole: 'tutor'
    });
    mocks.getCourseWithOrgData.mockResolvedValueOnce({ orgId: organizationId });
    mocks.assertCourseTeamMemberOrOrgAdmin.mockResolvedValueOnce(undefined);
    mocks.getPluginAnalyticsSummary.mockResolvedValueOnce({
      organizationId,
      courseId,
      totalCourses: 1,
      publishedCourses: 1,
      totalLearners: 5,
      totalEnrollments: 6,
      completedEnrollments: 2,
      totalSubmissions: 4,
      gradedSubmissions: 3,
      totalCertificates: 2
    });

    const summary = await getHostedAnalyticsSummary(installationId, organizationId, actorId, { courseId });
    expect(summary.totalLearners).toBe(5);
    expect(mocks.assertCourseTeamMemberOrOrgAdmin).toHaveBeenCalledWith(courseId, actorId);
  });
});
