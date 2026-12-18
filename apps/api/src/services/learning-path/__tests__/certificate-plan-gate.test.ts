import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  getLearningPathById: vi.fn(),
  getLearningPathByPublicId: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  listLearningPathCourses: vi.fn(),
  listCourseIdsWithLiveNonPathGrant: vi.fn(),
  getCourseCompletionStatsForProfile: vi.fn(),
  updateMemberProgress: vi.fn(),
  markMemberCompleted: vi.fn(),
  getLearningPathCertificate: vi.fn(),
  issueLearningPathCertificate: vi.fn(),
  getOrganizationById: vi.fn(),
  getProfileById: vi.fn(),
  orgHasCertificatesEnabled: vi.fn(),
  getActiveOrganizationMemberIdByOrgAndProfile: vi.fn(),
  trackServerEvent: vi.fn(),
  enqueueTransactionalEmail: vi.fn().mockResolvedValue(undefined),
  enqueueWorkerTemplateEmail: vi.fn().mockResolvedValue(true)
}));

const tx = { id: 'test-tx' };

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: mocks.transaction }
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  getLearningPathById: mocks.getLearningPathById,
  getLearningPathByPublicId: mocks.getLearningPathByPublicId,
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  listLearningPathCourses: mocks.listLearningPathCourses,
  listCourseIdsWithLiveNonPathGrant: mocks.listCourseIdsWithLiveNonPathGrant,
  getCourseCompletionStatsForProfile: mocks.getCourseCompletionStatsForProfile,
  listCourseCompletionStatsForProfile: async (courseIds: string[], profileId: string) => {
    const entries = await Promise.all(
      courseIds.map(
        async (courseId) => [courseId, await mocks.getCourseCompletionStatsForProfile(courseId, profileId)] as const
      )
    );

    return new Map(entries);
  },
  updateMemberProgress: mocks.updateMemberProgress,
  markMemberCompleted: mocks.markMemberCompleted,
  getLearningPathCertificate: mocks.getLearningPathCertificate,
  issueLearningPathCertificate: mocks.issueLearningPathCertificate
}));

vi.mock('@cio/db/queries/group', () => ({
  isCourseTeamMemberOrOrgAdmin: vi.fn().mockResolvedValue(false)
}));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationById: mocks.getOrganizationById,
  getActiveOrganizationMemberIdByOrgAndProfile: mocks.getActiveOrganizationMemberIdByOrgAndProfile
}));

vi.mock('@cio/db/queries', () => ({
  getOrganizationById: mocks.getOrganizationById
}));

vi.mock('@api/utils/plan-features', () => ({
  orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled
}));

// evaluatePathCompletion lives in core and reads the plan rule and email helper from there.
vi.mock('@cio/core/services/organization/plan-features', () => ({
  orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled
}));

vi.mock('@cio/core/services/learning-path/template-email', () => ({
  enqueueWorkerTemplateEmail: mocks.enqueueWorkerTemplateEmail
}));

vi.mock('@cio/db/queries/auth', () => ({
  getProfileById: mocks.getProfileById
}));

vi.mock('@cio/tracking', () => ({
  trackServerEvent: mocks.trackServerEvent,
  SERVER_EVENTS: {
    ENROLLMENT_COMPLETED: 'enrollment_completed',
    COURSE_COMPLETED: 'course_completed',
    CERTIFICATE_ISSUED: 'certificate_issued'
  }
}));

vi.mock('@api/services/jobs', () => ({
  enqueueTransactionalEmail: mocks.enqueueTransactionalEmail
}));

import { evaluatePathCompletion } from '../unlock';
import {
  assertLearningPathCertificateDownloadAllowed,
  assertLearningPathCertificatePreviewAllowed
} from '../certificate';

const PATH_ID = '11111111-1111-1111-1111-111111111111';

const mockPath = {
  id: PATH_ID,
  organizationId: 'org-1',
  name: 'Gated Path',
  certificate: { isDownloadable: true }
};

const mockMember = {
  id: 'm-1',
  completedAt: null,
  status: 'IN_PROGRESS',
  removedAt: null
};

const COMPLETED_MEMBER = {
  ...mockMember,
  status: 'COMPLETED',
  completedAt: '2026-01-01T00:00:00.000Z',
  progressPercent: 100,
  completedCourseCount: 1,
  currentCourseId: 'c-1'
};

function pathCourse(courseId: string, order: number) {
  return { id: `pc-${courseId}`, courseId, order };
}

function courseStats(isRecordedComplete: boolean) {
  return {
    totalLessons: 2,
    completedLessons: isRecordedComplete ? 2 : 0,
    totalExercises: 0,
    completedExercises: 0,
    totalActivities: 0,
    completedActivities: 0,
    isRecordedComplete,
    isComplete: isRecordedComplete
  };
}

describe('certificate plan gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (callback: (t: unknown) => Promise<unknown>) => callback(tx));
    mocks.getLearningPathById.mockResolvedValue(mockPath);
    mocks.getMemberByPathAndProfile.mockResolvedValue(mockMember);
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c-1', 1)]);
    mocks.listCourseIdsWithLiveNonPathGrant.mockResolvedValue(new Set());
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(courseStats(true));
    mocks.getOrganizationById.mockResolvedValue({ id: 'org-1', name: 'Org' });
    mocks.getActiveOrganizationMemberIdByOrgAndProfile.mockResolvedValue(1);
    mocks.markMemberCompleted.mockResolvedValue(true);
  });

  it('marks the path complete but skips issuance when the plan disables certificates', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never);

    expect(result.isComplete).toBe(true);
    expect(result.certificateId).toBeNull();
    expect(mocks.orgHasCertificatesEnabled).toHaveBeenCalledWith('org-1', tx);
    expect(mocks.issueLearningPathCertificate).not.toHaveBeenCalled();
    expect(mocks.markMemberCompleted).toHaveBeenCalledWith(
      'm-1',
      expect.objectContaining({ completedCourseCount: 1, currentCourseId: 'c-1' }),
      tx
    );
    expect(mocks.updateMemberProgress).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('issues the certificate when the plan enables certificates', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getLearningPathCertificate.mockResolvedValue(null);
    mocks.issueLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never);

    expect(result.isComplete).toBe(true);
    expect(result.certificateId).toBe('cert-1');
    expect(mocks.issueLearningPathCertificate).toHaveBeenCalled();
  });

  it('sends the completion email and tracks completion events on first completion', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getLearningPathCertificate.mockResolvedValue(null);
    mocks.issueLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });
    mocks.getProfileById.mockResolvedValue({ id: 'student-1', email: 'learner@example.com', fullname: 'Learner' });

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never);

    expect(result.isComplete).toBe(true);
    expect(mocks.trackServerEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'course_completed', orgId: 'org-1', userId: 'student-1' })
    );
    expect(mocks.trackServerEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'certificate_issued', orgId: 'org-1', userId: 'student-1' })
    );
    // Completion email is fire-and-forget; flush it before asserting.
    await vi.waitFor(() => {
      expect(mocks.enqueueWorkerTemplateEmail).toHaveBeenCalledWith(
        'studentLearningPathCompletion',
        expect.objectContaining({
          to: 'learner@example.com',
          fields: expect.objectContaining({
            learningPathName: 'Gated Path',
            studentName: 'Learner',
            certificateAvailable: true
          }),
          idempotencyKey: 'learning-path-completion:m-1',
          preference: { organizationId: 'org-1', recipientProfileId: 'student-1' }
        })
      );
    });
  });

  it('records learner activity by default and leaves it alone for non-learner syncs', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(courseStats(false));

    await evaluatePathCompletion(PATH_ID, 'student-1', tx as never);
    expect(mocks.updateMemberProgress).toHaveBeenLastCalledWith(
      'm-1',
      expect.objectContaining({ status: 'NOT_STARTED', lastActivityAt: expect.any(String) }),
      tx
    );

    await evaluatePathCompletion(PATH_ID, 'student-1', tx as never, { recordActivity: false });
    expect(mocks.updateMemberProgress).toHaveBeenLastCalledWith(
      'm-1',
      expect.not.objectContaining({ lastActivityAt: expect.anything() }),
      tx
    );
  });

  it('sends no completion email or events on repeat evaluation', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getMemberByPathAndProfile.mockResolvedValue(COMPLETED_MEMBER);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });
    mocks.getProfileById.mockResolvedValue({ id: 'student-1', email: 'learner@example.com', fullname: 'Learner' });

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never, { recordActivity: false });

    expect(result.isComplete).toBe(true);
    expect(mocks.markMemberCompleted).not.toHaveBeenCalled();
    expect(mocks.updateMemberProgress).not.toHaveBeenCalled();
    expect(mocks.trackServerEvent).not.toHaveBeenCalled();
  });

  it('sends no completion email or events when an overlapping evaluation recorded the completion first', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });
    mocks.markMemberCompleted.mockResolvedValue(false);

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never, { recordActivity: false });

    expect(result).toMatchObject({ isComplete: true, certificateId: 'cert-1' });
    expect(mocks.trackServerEvent).not.toHaveBeenCalled();
    expect(mocks.enqueueWorkerTemplateEmail).not.toHaveBeenCalled();
  });

  it('keeps a completed member complete when the path gains a course they have not done', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getMemberByPathAndProfile.mockResolvedValue(COMPLETED_MEMBER);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c-1', 1), pathCourse('c-new', 2)]);
    mocks.getCourseCompletionStatsForProfile.mockImplementation(async (courseId: string) =>
      courseStats(courseId === 'c-1')
    );

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never, { recordActivity: false });

    expect(result).toEqual({
      isComplete: true,
      completedAt: '2026-01-01T00:00:00.000Z',
      certificateId: 'cert-1',
      progressPercent: 100
    });
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { completedCourseCount: 1, currentCourseId: 'c-new', progressPercent: 100 },
      tx
    );
    expect(mocks.trackServerEvent).not.toHaveBeenCalled();
  });

  it('issues a missing certificate to a member kept complete after the path gained a course', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getMemberByPathAndProfile.mockResolvedValue(COMPLETED_MEMBER);
    mocks.getLearningPathCertificate.mockResolvedValue(null);
    mocks.issueLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-2' });
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c-1', 1), pathCourse('c-new', 2)]);
    mocks.getCourseCompletionStatsForProfile.mockImplementation(async (courseId: string) =>
      courseStats(courseId === 'c-1')
    );

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never);

    expect(result.certificateId).toBe('cert-2');
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { completedCourseCount: 1, currentCourseId: 'c-new', progressPercent: 100, lastActivityAt: expect.any(String) },
      tx
    );
    expect(mocks.trackServerEvent).not.toHaveBeenCalled();
  });

  it('keeps a completed path complete when a course the member had completed is no longer complete', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getMemberByPathAndProfile.mockResolvedValue(COMPLETED_MEMBER);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c-1', 1), pathCourse('c-2', 2)]);
    mocks.getCourseCompletionStatsForProfile.mockImplementation(async (courseId: string) =>
      courseStats(courseId === 'c-1')
    );

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never, { recordActivity: false });

    expect(result).toMatchObject({ isComplete: true, certificateId: 'cert-1', progressPercent: 100 });
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { completedCourseCount: 1, currentCourseId: 'c-2', progressPercent: 100 },
      tx
    );
    expect(mocks.issueLearningPathCertificate).not.toHaveBeenCalled();
  });

  it('keeps a completed path complete when none of its courses is published any more', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getMemberByPathAndProfile.mockResolvedValue(COMPLETED_MEMBER);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });
    mocks.listLearningPathCourses.mockResolvedValue([]);

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never, { recordActivity: false });

    expect(result).toMatchObject({ isComplete: true, certificateId: 'cert-1' });
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { completedCourseCount: 0, currentCourseId: null, progressPercent: 100 },
      tx
    );
  });

  it('never completes a path with no published courses for a member who has not finished it', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({
      ...COMPLETED_MEMBER,
      status: 'IN_PROGRESS',
      completedAt: null
    });
    mocks.listLearningPathCourses.mockResolvedValue([]);

    const result = await evaluatePathCompletion(PATH_ID, 'student-1', tx as never, { recordActivity: false });

    expect(result.isComplete).toBe(false);
    expect(mocks.markMemberCompleted).not.toHaveBeenCalled();
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { status: 'NOT_STARTED', completedAt: null, progressPercent: 0, completedCourseCount: 0, currentCourseId: null },
      tx
    );
  });

  it('opens its own transaction for the completion write and certificate when given no client', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getLearningPathCertificate.mockResolvedValue(null);
    mocks.issueLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });

    await evaluatePathCompletion(PATH_ID, 'student-1');

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.markMemberCompleted).toHaveBeenCalledWith('m-1', expect.anything(), tx);
    expect(mocks.issueLearningPathCertificate).toHaveBeenCalledWith(expect.anything(), tx);
  });

  it('blocks certificate download when the plan disables certificates', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ ...mockMember, status: 'COMPLETED' });
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1', issuedAt: '2026-01-01' });
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);

    await expect(assertLearningPathCertificateDownloadAllowed(PATH_ID, 'student-1')).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
      statusCode: 403
    });
  });

  it('allows certificate download when the plan enables certificates', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ ...mockMember, status: 'COMPLETED' });
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1', issuedAt: '2026-01-01' });
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);

    const issued = await assertLearningPathCertificateDownloadAllowed(PATH_ID, 'student-1');

    expect(issued).toEqual({ certificateId: 'cert-1', issuedAt: '2026-01-01' });
  });

  it('blocks download of a revoked certificate', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ ...mockMember, status: 'COMPLETED' });
    mocks.getLearningPathCertificate.mockResolvedValue({
      certificateId: 'cert-1',
      issuedAt: '2026-01-01',
      revokedAt: '2026-02-01T00:00:00.000Z'
    });
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);

    await expect(assertLearningPathCertificateDownloadAllowed(PATH_ID, 'student-1')).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
      statusCode: 403
    });
  });

  it('still allows download of an expired certificate', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ ...mockMember, status: 'COMPLETED' });
    mocks.getLearningPathCertificate.mockResolvedValue({
      certificateId: 'cert-1',
      issuedAt: '2025-01-01',
      revokedAt: null,
      expiresAt: '2025-06-01T00:00:00.000Z'
    });
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);

    await expect(assertLearningPathCertificateDownloadAllowed(PATH_ID, 'student-1')).resolves.toMatchObject({
      certificateId: 'cert-1'
    });
  });

  it('lets a student who finished an unpublished path download its certificate, as for an unpublished course', async () => {
    mocks.getLearningPathById.mockResolvedValue({ ...mockPath, isPublished: false });
    mocks.getMemberByPathAndProfile.mockResolvedValue(COMPLETED_MEMBER);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1', issuedAt: '2026-01-01' });
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);

    const issued = await assertLearningPathCertificateDownloadAllowed(PATH_ID, 'student-1');

    expect(issued).toEqual({ certificateId: 'cert-1', issuedAt: '2026-01-01' });
  });

  it('blocks certificate download once the org membership is no longer active', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ ...mockMember, status: 'COMPLETED' });
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1', issuedAt: '2026-01-01' });
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getActiveOrganizationMemberIdByOrgAndProfile.mockResolvedValue(null);

    await expect(assertLearningPathCertificateDownloadAllowed(PATH_ID, 'student-1')).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
      statusCode: 403
    });
    expect(mocks.getActiveOrganizationMemberIdByOrgAndProfile).toHaveBeenCalledWith('org-1', 'student-1');
  });

  it('still allows team preview without a plan check', async () => {
    mocks.getLearningPathById.mockResolvedValue(mockPath);

    await expect(
      assertLearningPathCertificatePreviewAllowed(PATH_ID, 'admin-1', { 'org-1': ROLE.ADMIN })
    ).resolves.toBeUndefined();
    expect(mocks.orgHasCertificatesEnabled).not.toHaveBeenCalled();
  });
});
