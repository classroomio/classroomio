import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCertificateByVerifyCode: vi.fn(),
  getCourseById: vi.fn(),
  getLearningPathByIdIncludingDeleted: vi.fn(),
  getOrganizationById: vi.fn(),
  getProfileById: vi.fn(),
  getLearningPathCertificateByVerifyCode: vi.fn(),
  getCourseOrganizationId: vi.fn()
}));

vi.mock('@cio/db/queries/certificate/certificate', () => ({
  getCertificateByVerifyCode: mocks.getCertificateByVerifyCode
}));
vi.mock('@cio/db/queries', () => ({
  getCourseById: mocks.getCourseById,
  getOrganizationById: mocks.getOrganizationById,
  getProfileById: mocks.getProfileById
}));
vi.mock('@cio/db/queries/learning-path', () => ({
  getLearningPathByIdIncludingDeleted: mocks.getLearningPathByIdIncludingDeleted,
  getLearningPathCertificateByVerifyCode: mocks.getLearningPathCertificateByVerifyCode
}));
vi.mock('@cio/db/queries/tag', () => ({ getCourseOrganizationId: mocks.getCourseOrganizationId }));

import { getVerifyCertificatePublicView } from '../verify';

const ORG_ID = 'org-1';
const issuedAt = '2026-01-01T00:00:00.000Z';

const pathIssue = {
  learningPathId: 'path-1',
  profileId: 'profile-1',
  verifyCode: '7KQM4XH2',
  issuedAt,
  expiresAt: null,
  revokedAt: null,
  metadata: {}
};

describe('getVerifyCertificatePublicView', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getProfileById.mockResolvedValue({ fullname: 'Ada Lovelace' });
    mocks.getOrganizationById.mockResolvedValue({ name: 'Acme Academy', avatarUrl: null });
    mocks.getCertificateByVerifyCode.mockResolvedValue(null);
    mocks.getLearningPathCertificateByVerifyCode.mockResolvedValue(null);
  });

  it('returns null without a lookup for a malformed code', async () => {
    await expect(getVerifyCertificatePublicView('0000-0000')).resolves.toBeNull();

    expect(mocks.getCertificateByVerifyCode).not.toHaveBeenCalled();
    expect(mocks.getLearningPathCertificateByVerifyCode).not.toHaveBeenCalled();
  });

  it('resolves a course certificate and never queries paths', async () => {
    mocks.getCertificateByVerifyCode.mockResolvedValue({ ...pathIssue, courseId: 'course-1' });
    mocks.getCourseOrganizationId.mockResolvedValue(ORG_ID);
    mocks.getCourseById.mockResolvedValue([{ title: 'Intro to React', certificate: {} }]);

    const view = await getVerifyCertificatePublicView('7kqm-4xh2', ORG_ID);

    expect(view).toMatchObject({ type: 'course', title: 'Intro to React', courseTitle: 'Intro to React' });
    expect(mocks.getLearningPathCertificateByVerifyCode).not.toHaveBeenCalled();
  });

  it('resolves a learning path certificate when no course certificate has the code', async () => {
    mocks.getLearningPathCertificateByVerifyCode.mockResolvedValue(pathIssue);
    mocks.getLearningPathByIdIncludingDeleted.mockResolvedValue({
      name: 'Full-Stack Path',
      status: 'ACTIVE',
      organizationId: ORG_ID,
      certificate: {}
    });

    const view = await getVerifyCertificatePublicView('7KQM-4XH2', ORG_ID);

    expect(view).toMatchObject({
      type: 'learning_path',
      status: 'valid',
      title: 'Full-Stack Path',
      courseTitle: 'Full-Stack Path',
      recipientName: 'Ada Lovelace',
      certificateCode: '7KQM-4XH2'
    });
  });

  it('derives revoked and expired status for a path certificate', async () => {
    mocks.getLearningPathByIdIncludingDeleted.mockResolvedValue({
      name: 'P',
      status: 'ACTIVE',
      organizationId: ORG_ID,
      certificate: {}
    });

    mocks.getLearningPathCertificateByVerifyCode.mockResolvedValue({
      ...pathIssue,
      revokedAt: '2026-02-01T00:00:00.000Z'
    });
    await expect(getVerifyCertificatePublicView('7KQM4XH2')).resolves.toMatchObject({ status: 'revoked' });

    mocks.getLearningPathCertificateByVerifyCode.mockResolvedValue({
      ...pathIssue,
      expiresAt: '2026-01-02T00:00:00.000Z'
    });
    await expect(getVerifyCertificatePublicView('7KQM4XH2')).resolves.toMatchObject({ status: 'expired' });
  });

  it('returns null for a path certificate outside the requested organization', async () => {
    mocks.getLearningPathCertificateByVerifyCode.mockResolvedValue(pathIssue);
    mocks.getLearningPathByIdIncludingDeleted.mockResolvedValue({
      name: 'P',
      status: 'ACTIVE',
      organizationId: 'other-org',
      certificate: {}
    });

    await expect(getVerifyCertificatePublicView('7KQM4XH2', ORG_ID)).resolves.toBeNull();
  });

  it('still verifies a certificate after its path was deleted', async () => {
    mocks.getLearningPathCertificateByVerifyCode.mockResolvedValue(pathIssue);
    mocks.getLearningPathByIdIncludingDeleted.mockResolvedValue({
      name: 'Retired Path',
      status: 'DELETED',
      organizationId: ORG_ID,
      certificate: {}
    });

    await expect(getVerifyCertificatePublicView('7KQM4XH2', ORG_ID)).resolves.toMatchObject({
      type: 'learning_path',
      status: 'valid',
      title: 'Retired Path'
    });
  });

  it('returns null when the path row is gone and for an unknown code', async () => {
    mocks.getLearningPathCertificateByVerifyCode.mockResolvedValue(pathIssue);
    mocks.getLearningPathByIdIncludingDeleted.mockResolvedValue(null);
    await expect(getVerifyCertificatePublicView('7KQM4XH2', ORG_ID)).resolves.toBeNull();

    mocks.getLearningPathCertificateByVerifyCode.mockResolvedValue(null);
    await expect(getVerifyCertificatePublicView('ZZZZ-ZZZZ', ORG_ID)).resolves.toBeNull();
  });
});
