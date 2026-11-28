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
  getPluginCoursesList: vi.fn(),
  getPluginIssuedCertificatesList: vi.fn(),
  getPluginLessonAccessContext: vi.fn(),
  getPluginLessonContent: vi.fn(),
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
  getPluginCourseById: vi.fn(),
  getPluginCoursesList: mocks.getPluginCoursesList,
  getPluginCourseStructure: vi.fn(),
  getPluginExerciseById: vi.fn(),
  getPluginExercisesList: vi.fn(),
  getPluginIssuedCertificateById: vi.fn(),
  getPluginIssuedCertificatesList: mocks.getPluginIssuedCertificatesList,
  getPluginLessonAccessContext: mocks.getPluginLessonAccessContext,
  getPluginLessonById: vi.fn(),
  getPluginLessonContent: mocks.getPluginLessonContent,
  getPluginLessonsByCourseId: vi.fn(),
  getProfileById: vi.fn(),
  recordPluginAuditEvent: mocks.recordPluginAuditEvent,
  updateCourse: mocks.updateCourse
}));

import {
  applyHostedCertificateTemplate,
  getHostedInstallationSettings,
  getHostedLessonContent,
  listHostedCertificates,
  listHostedCourses,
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
});
