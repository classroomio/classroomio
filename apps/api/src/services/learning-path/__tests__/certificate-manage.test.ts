import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorCodes } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  resolveLearningPath: vi.fn(),
  assertCanManageLearningPath: vi.fn(),
  getProfileById: vi.fn(),
  getLearningPathCertificate: vi.fn(),
  getLearningPathCertificateById: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  insertLearningPathCertificateEvent: vi.fn(),
  listLearningPathCertificateEvents: vi.fn(),
  reinstateLearningPathCertificate: vi.fn(),
  revokeLearningPathCertificate: vi.fn(),
  updateLearningPathCertificateMetadata: vi.fn(),
  assertCertificatesEnabled: vi.fn()
}));

const tx = { id: 'tx' };

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: mocks.transaction } }));
vi.mock('@cio/db/queries', () => ({ getProfileById: mocks.getProfileById }));
vi.mock('@cio/db/queries/learning-path', () => ({
  getLearningPathCertificate: mocks.getLearningPathCertificate,
  getLearningPathCertificateById: mocks.getLearningPathCertificateById,
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  insertLearningPathCertificateEvent: mocks.insertLearningPathCertificateEvent,
  listLearningPathCertificateEvents: mocks.listLearningPathCertificateEvents,
  reinstateLearningPathCertificate: mocks.reinstateLearningPathCertificate,
  revokeLearningPathCertificate: mocks.revokeLearningPathCertificate,
  updateLearningPathCertificateMetadata: mocks.updateLearningPathCertificateMetadata
}));
vi.mock('@api/services/course/certificate-plan', () => ({
  assertCertificatesEnabled: mocks.assertCertificatesEnabled
}));
vi.mock('../learning-path', () => ({
  resolveLearningPath: mocks.resolveLearningPath,
  assertCanManageLearningPath: mocks.assertCanManageLearningPath
}));

import {
  getPathCertificateDetails,
  getPathMemberCertificateDetails,
  reinstatePathCertificate,
  revokePathCertificate,
  updatePathCertificateMetadata
} from '../certificate-manage';

const PATH_ID = 'path-1';
const CERT_ID = 'cert-1';

describe('learning path certificate management', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, name: 'Path', organizationId: 'org-1' });
    mocks.transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));
    mocks.getLearningPathCertificateById.mockResolvedValue({ id: CERT_ID, learningPathId: PATH_ID, revokedAt: null });
  });

  it('rejects a caller who cannot manage the path before touching the certificate', async () => {
    mocks.assertCanManageLearningPath.mockRejectedValue(new Error('forbidden'));

    await expect(
      revokePathCertificate(PATH_ID, CERT_ID, 'student-1', undefined, { reason: 'Issued by mistake' })
    ).rejects.toThrow('forbidden');
    await expect(reinstatePathCertificate(PATH_ID, CERT_ID, 'student-1', undefined)).rejects.toThrow('forbidden');
    await expect(getPathMemberCertificateDetails(PATH_ID, 'p1', 'student-1', undefined)).rejects.toThrow('forbidden');

    expect(mocks.getLearningPathCertificateById).not.toHaveBeenCalled();
    expect(mocks.revokeLearningPathCertificate).not.toHaveBeenCalled();
  });

  it('treats a certificate from another path as not found', async () => {
    mocks.getLearningPathCertificateById.mockResolvedValue({
      id: CERT_ID,
      learningPathId: 'other-path',
      revokedAt: null
    });

    await expect(
      revokePathCertificate(PATH_ID, CERT_ID, 'tutor-1', undefined, { reason: 'Fraud or policy violation' })
    ).rejects.toMatchObject({ statusCode: 404, code: ErrorCodes.LEARNING_PATH_CERTIFICATE_NOT_FOUND });
    await expect(reinstatePathCertificate(PATH_ID, CERT_ID, 'tutor-1', undefined)).rejects.toMatchObject({
      statusCode: 404
    });
    expect(mocks.revokeLearningPathCertificate).not.toHaveBeenCalled();
  });

  it('revokes in one transaction and records the actor and the combined reason', async () => {
    mocks.revokeLearningPathCertificate.mockResolvedValue({ id: CERT_ID, status: 'revoked' });

    await revokePathCertificate(PATH_ID, CERT_ID, 'tutor-1', undefined, { reason: 'Other', note: 'Duplicate account' });

    expect(mocks.revokeLearningPathCertificate).toHaveBeenCalledWith(
      CERT_ID,
      expect.objectContaining({ revokedBy: 'tutor-1', revokeReason: 'Other · Duplicate account' }),
      tx
    );
    expect(mocks.insertLearningPathCertificateEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        certificateIssueId: CERT_ID,
        action: 'revoked',
        actorId: 'tutor-1',
        reason: 'Other · Duplicate account'
      }),
      tx
    );
  });

  it('rejects revoking a certificate that is already revoked', async () => {
    mocks.getLearningPathCertificateById.mockResolvedValue({
      id: CERT_ID,
      learningPathId: PATH_ID,
      revokedAt: '2026-01-01T00:00:00.000Z'
    });

    await expect(
      revokePathCertificate(PATH_ID, CERT_ID, 'tutor-1', undefined, { reason: 'Learner request' })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('reinstates and logs the actor, and rejects a certificate that is not revoked', async () => {
    mocks.reinstateLearningPathCertificate.mockResolvedValueOnce({ id: CERT_ID, status: 'valid' });

    await reinstatePathCertificate(PATH_ID, CERT_ID, 'tutor-1', undefined);

    expect(mocks.insertLearningPathCertificateEvent).toHaveBeenCalledWith(
      { certificateIssueId: CERT_ID, action: 'reinstated', actorId: 'tutor-1' },
      tx
    );

    mocks.reinstateLearningPathCertificate.mockResolvedValueOnce(null);

    await expect(reinstatePathCertificate(PATH_ID, CERT_ID, 'tutor-1', undefined)).rejects.toMatchObject({
      statusCode: 400
    });
  });

  it('returns details with the revoker name and the activity log', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'member-1' });
    mocks.getLearningPathCertificate.mockResolvedValue({ id: CERT_ID, revokedBy: 'tutor-1' });
    mocks.getProfileById.mockImplementation(async (id: string) =>
      id === 'tutor-1'
        ? { id, fullname: 'Tutor Tia', email: 't@x.test' }
        : { id, fullname: 'Ada Lovelace', email: 'a@x.test' }
    );
    mocks.listLearningPathCertificateEvents.mockResolvedValue([{ id: 'event-1', action: 'revoked' }]);

    const details = await getPathMemberCertificateDetails(PATH_ID, 'profile-1', 'tutor-1', undefined);

    expect(details.certificate.revokedByName).toBe('Tutor Tia');
    expect(details.profile?.fullname).toBe('Ada Lovelace');
    expect(details.events).toHaveLength(1);
    expect(details.learningPath).toEqual({ id: PATH_ID, title: 'Path' });
  });

  it('returns 404 when the learner has no certificate', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);

    await expect(getPathMemberCertificateDetails(PATH_ID, 'profile-1', 'tutor-1', undefined)).rejects.toMatchObject({
      statusCode: 404
    });
  });

  it('returns the details of a certificate looked up by id, with its history', async () => {
    mocks.getLearningPathCertificateById.mockResolvedValue({
      id: CERT_ID,
      learningPathId: PATH_ID,
      profileId: 'profile-1',
      revokedAt: null,
      revokedBy: null
    });
    mocks.getProfileById.mockResolvedValue({ id: 'profile-1', fullname: 'Ada', email: 'ada@example.com' });
    mocks.listLearningPathCertificateEvents.mockResolvedValue([{ id: 'event-1', action: 'reinstated' }]);

    const result = await getPathCertificateDetails(PATH_ID, CERT_ID, 'tutor-1', undefined);

    expect(result.profile).toEqual({ id: 'profile-1', fullname: 'Ada', email: 'ada@example.com' });
    expect(result.events).toEqual([{ id: 'event-1', action: 'reinstated' }]);
    expect(result.learningPath).toEqual({ id: PATH_ID, title: 'Path' });
  });

  it('treats a certificate of another path as not found when looked up by id', async () => {
    mocks.getLearningPathCertificateById.mockResolvedValue({ id: CERT_ID, learningPathId: 'other-path' });

    await expect(getPathCertificateDetails(PATH_ID, CERT_ID, 'tutor-1', undefined)).rejects.toMatchObject({
      code: ErrorCodes.LEARNING_PATH_CERTIFICATE_NOT_FOUND,
      statusCode: 404
    });
  });

  describe('updatePathCertificateMetadata', () => {
    it('stops a caller who cannot manage the path before the plan check or any write', async () => {
      mocks.assertCanManageLearningPath.mockRejectedValue(new Error('forbidden'));

      await expect(
        updatePathCertificateMetadata(PATH_ID, CERT_ID, 'student-1', undefined, { cohort: '2026' })
      ).rejects.toThrow('forbidden');
      expect(mocks.assertCertificatesEnabled).not.toHaveBeenCalled();
      expect(mocks.updateLearningPathCertificateMetadata).not.toHaveBeenCalled();
    });

    it('requires a plan with certificates', async () => {
      mocks.assertCertificatesEnabled.mockRejectedValue(new Error('upgrade'));

      await expect(
        updatePathCertificateMetadata(PATH_ID, CERT_ID, 'tutor-1', undefined, { cohort: '2026' })
      ).rejects.toThrow('upgrade');
      expect(mocks.updateLearningPathCertificateMetadata).not.toHaveBeenCalled();
    });

    it('rejects a revoked certificate with 400', async () => {
      mocks.getLearningPathCertificateById.mockResolvedValue({
        id: CERT_ID,
        learningPathId: PATH_ID,
        revokedAt: '2026-01-01T00:00:00.000Z'
      });

      await expect(
        updatePathCertificateMetadata(PATH_ID, CERT_ID, 'tutor-1', undefined, { cohort: '2026' })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.updateLearningPathCertificateMetadata).not.toHaveBeenCalled();
    });

    it('treats a certificate of another path as not found', async () => {
      mocks.getLearningPathCertificateById.mockResolvedValue({ id: CERT_ID, learningPathId: 'other-path' });

      await expect(
        updatePathCertificateMetadata(PATH_ID, CERT_ID, 'tutor-1', undefined, { cohort: '2026' })
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it('saves the metadata and returns the updated certificate', async () => {
      const updated = { id: CERT_ID, metadata: { cohort: '2026' } };
      mocks.updateLearningPathCertificateMetadata.mockResolvedValue(updated);

      const result = await updatePathCertificateMetadata(PATH_ID, CERT_ID, 'tutor-1', undefined, { cohort: '2026' });

      expect(result).toBe(updated);
      expect(mocks.updateLearningPathCertificateMetadata).toHaveBeenCalledWith(CERT_ID, { cohort: '2026' });
    });

    it('returns 400 when the certificate is revoked between the read and the write', async () => {
      mocks.updateLearningPathCertificateMetadata.mockResolvedValue(null);

      await expect(
        updatePathCertificateMetadata(PATH_ID, CERT_ID, 'tutor-1', undefined, { cohort: '2026' })
      ).rejects.toMatchObject({ statusCode: 400 });
    });
  });
});
