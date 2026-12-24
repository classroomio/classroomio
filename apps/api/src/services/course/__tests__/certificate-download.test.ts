import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCourseById: vi.fn(),
  getCourseCertificationRow: vi.fn(),
  getCourseProgress: vi.fn(),
  getCourseOrganizationId: vi.fn(),
  getActiveOrganizationPlan: vi.fn(),
  claimMemberCertificateEarned: vi.fn(),
  claimMemberCompleted: vi.fn(),
  emitWebhookEvent: vi.fn(),
  pathCertificatesReplaceCourseCertificate: vi.fn()
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  pathCertificatesReplaceCourseCertificate: mocks.pathCertificatesReplaceCourseCertificate
}));

vi.mock('@cio/db/queries/course/course', () => ({
  getCourseById: mocks.getCourseById,
  getCourseCertificationRow: mocks.getCourseCertificationRow,
  getCourseProgress: mocks.getCourseProgress
}));

vi.mock('@cio/db/queries/activity/activity', () => ({
  getActivitiesByCourseId: vi.fn().mockResolvedValue([]),
  getActivityCompletionsByProfile: vi.fn().mockResolvedValue([])
}));

vi.mock('@cio/db/queries/course/compliance', () => ({
  getComplianceCycleStartIso: vi.fn()
}));
vi.mock('@cio/db/queries/course/people', () => ({
  claimMemberCertificateEarned: mocks.claimMemberCertificateEarned,
  claimMemberCompleted: mocks.claimMemberCompleted
}));

vi.mock('@cio/core/services/webhook/emit', () => ({ emitWebhookEvent: mocks.emitWebhookEvent }));

vi.mock('@cio/db/queries/tag', () => ({
  getCourseOrganizationId: mocks.getCourseOrganizationId
}));

vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: mocks.getActiveOrganizationPlan
}));

vi.mock('@cio/db/queries/certificate/certificate', () => ({
  getLatestCertificateByCourseProfile: vi.fn(async () => null),
  getCertificateByCourseProfile: vi.fn(async () => null),
  verifyCodeExists: vi.fn(async () => false),
  createCertificateIssue: vi.fn(async () => null),
  updateCertificateVerifyCode: vi.fn(async () => null)
}));

vi.mock('@cio/core/utils/redis/org-stats-cache', () => ({ invalidateOrgStats: vi.fn() }));
vi.mock('@cio/tracking', () => ({ trackServerEvent: vi.fn(), SERVER_EVENTS: {} }));
vi.mock('@api/utils/course-completion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@api/utils/course-completion')>();

  return { ...actual, scheduleCertificationCompletionWork: vi.fn() };
});

import { assertCertificateDownloadAllowed, evaluateCourseCertification } from '../completion';

const completedProgress = {
  groupMemberId: 'member-1',
  lessonsCompleted: 2,
  lessonsCount: 2,
  exercisesCompleted: 0,
  exercisesCount: 0,
  completedAt: null,
  certificateEarnedAt: null
};

describe('assertCertificateDownloadAllowed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCourseProgress.mockResolvedValue(completedProgress);
    mocks.getCourseCertificationRow.mockResolvedValue({ orgId: 'org-1', type: 'SELF_PACED', certificate: {} });
    mocks.getCourseById.mockResolvedValue([{ certificate: { isDownloadable: true } }]);
    mocks.getCourseOrganizationId.mockResolvedValue('org-1');
    mocks.pathCertificatesReplaceCourseCertificate.mockResolvedValue(false);
  });

  it('allows a learner who met the requirements when the plan includes certificates', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'EARLY_ADOPTER' });

    await expect(assertCertificateDownloadAllowed('course-1', 'ada')).resolves.toBeUndefined();
  });

  it.each([
    ['the Basic plan', { planName: 'BASIC' }],
    ['no active plan', null]
  ])('rejects with UPGRADE_REQUIRED on %s, even for a learner who met the requirements', async (_label, plan) => {
    mocks.getActiveOrganizationPlan.mockResolvedValue(plan);

    await expect(assertCertificateDownloadAllowed('course-1', 'ada')).rejects.toMatchObject({
      code: 'UPGRADE_REQUIRED',
      statusCode: 403
    });
  });

  it('rejects when a path certificate replaces the course certificate and none was earned before', async () => {
    mocks.pathCertificatesReplaceCourseCertificate.mockResolvedValue(true);
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'EARLY_ADOPTER' });

    await expect(assertCertificateDownloadAllowed('course-1', 'ada')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      statusCode: 403
    });
    expect(mocks.claimMemberCertificateEarned).not.toHaveBeenCalled();
  });

  it('still allows a certificate earned before the replacement policy applied', async () => {
    mocks.pathCertificatesReplaceCourseCertificate.mockResolvedValue(true);
    mocks.getCourseProgress.mockResolvedValue({ ...completedProgress, certificateEarnedAt: '2026-09-01T00:00:00Z' });
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'EARLY_ADOPTER' });

    await expect(assertCertificateDownloadAllowed('course-1', 'ada')).resolves.toBeUndefined();
  });

  it('rejects a certificate earned before the org moved to the Basic plan', async () => {
    mocks.getCourseProgress.mockResolvedValue({ ...completedProgress, certificateEarnedAt: '2026-09-01T00:00:00Z' });
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'BASIC' });

    await expect(assertCertificateDownloadAllowed('course-1', 'ada')).rejects.toMatchObject({
      code: 'UPGRADE_REQUIRED'
    });
  });
});

describe('evaluateCourseCertification webhooks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCourseProgress.mockResolvedValue(completedProgress);
    mocks.getCourseCertificationRow.mockResolvedValue({ orgId: 'org-1', type: 'SELF_PACED', certificate: {} });
    mocks.claimMemberCompleted.mockResolvedValue(true);
    mocks.claimMemberCertificateEarned.mockResolvedValue(true);
    mocks.pathCertificatesReplaceCourseCertificate.mockResolvedValue(false);
  });

  it('emits course.completed without a certificate when the plan has no certificates', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'BASIC' });

    await evaluateCourseCertification('course-1', 'ada');

    const emittedTypes = mocks.emitWebhookEvent.mock.calls.map(([, type]) => type);
    expect(emittedTypes).toEqual(['course.completed']);
    expect(mocks.claimMemberCertificateEarned).not.toHaveBeenCalled();
  });

  it('emits both events when the plan includes certificates', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'EARLY_ADOPTER' });

    await evaluateCourseCertification('course-1', 'ada');

    const emittedTypes = mocks.emitWebhookEvent.mock.calls.map(([, type]) => type);
    expect(emittedTypes).toEqual(['course.completed', 'course.certificate.issued']);
  });

  it('does not announce completion twice', async () => {
    mocks.getCourseProgress.mockResolvedValue({ ...completedProgress, completedAt: '2026-10-01T00:00:00Z' });
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'BASIC' });

    await evaluateCourseCertification('course-1', 'ada');

    expect(mocks.emitWebhookEvent).not.toHaveBeenCalled();
    expect(mocks.claimMemberCompleted).not.toHaveBeenCalled();
  });

  it('announces a completion made after the certificate deadline without issuing a certificate', async () => {
    mocks.getCourseCertificationRow.mockResolvedValue({
      orgId: 'org-1',
      type: 'SELF_PACED',
      certificate: { deadline: '2020-01-01T00:00:00.000Z' }
    });
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'EARLY_ADOPTER' });

    await evaluateCourseCertification('course-1', 'ada');

    const emittedTypes = mocks.emitWebhookEvent.mock.calls.map(([, type]) => type);
    expect(emittedTypes).toEqual(['course.completed']);
    expect(mocks.claimMemberCertificateEarned).not.toHaveBeenCalled();
  });

  it('leaves the completion of a compliance course to the compliance cycle', async () => {
    mocks.getCourseCertificationRow.mockResolvedValue({ orgId: 'org-1', type: 'COMPLIANCE', certificate: {} });
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'EARLY_ADOPTER' });

    await evaluateCourseCertification('course-1', 'ada');

    expect(mocks.emitWebhookEvent).not.toHaveBeenCalled();
  });
});
