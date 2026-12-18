import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveLearningPath: vi.fn(),
  assertCanManageLearningPath: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  getLearningPathCertificate: vi.fn(),
  issueLearningPathCertificate: vi.fn(),
  getOrganizationById: vi.fn(),
  getActiveOrganizationMemberIdByOrgAndProfile: vi.fn(),
  orgHasCertificatesEnabled: vi.fn(),
  getProfileById: vi.fn()
}));

vi.mock('../learning-path', () => ({
  resolveLearningPath: mocks.resolveLearningPath,
  assertCanManageLearningPath: mocks.assertCanManageLearningPath
}));
vi.mock('@cio/db/queries/learning-path', () => ({
  getLearningPathCertificate: mocks.getLearningPathCertificate,
  issueLearningPathCertificate: mocks.issueLearningPathCertificate,
  getMemberById: vi.fn(),
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  listLearningPathCertificateIssues: vi.fn()
}));
vi.mock('@cio/db/queries', () => ({ getOrganizationById: mocks.getOrganizationById }));
vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationMemberIdByOrgAndProfile: mocks.getActiveOrganizationMemberIdByOrgAndProfile
}));
vi.mock('@cio/db/queries/auth/profile', () => ({ getProfileById: mocks.getProfileById }));
vi.mock('@api/utils/plan-features', () => ({ orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled }));
vi.mock('@api/services/course/certificate-plan', () => ({ assertCertificatesEnabled: vi.fn() }));

import {
  assembleLearningPathCertificateRender,
  assembleLearningPathOwnerPreviewRender,
  assertLearningPathCertificateDownloadAllowed
} from '../certificate';

const path = {
  id: 'path-1',
  name: 'Full-Stack Path',
  description: 'desc',
  organizationId: 'org-1',
  certificate: { isDownloadable: true, expiresAfterMonths: 12 }
};

const organization = {
  name: 'Acme Academy',
  avatarUrl: null,
  siteName: 'acme',
  customDomain: 'learn.acme.test',
  isCustomDomainVerified: true
};

const issuedRow = {
  certificateId: 'N° 0001',
  issuedAt: '2026-01-01T00:00:00.000Z',
  verifyCode: '7KQM4XH2',
  revokedAt: null,
  expiresAt: null
};

describe('learning path certificate verify data', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.resolveLearningPath.mockResolvedValue(path);
    mocks.getOrganizationById.mockResolvedValue(organization);
    mocks.getProfileById.mockResolvedValue({ fullname: 'Ada Lovelace' });
  });

  it('prints the issued code and a verify url on the organization host', async () => {
    const { data } = await assembleLearningPathCertificateRender('path-1', 'student-1', {}, issuedRow);

    expect(data.verifyCode).toBe('7KQM-4XH2');
    expect(data.verifyUrl).toBe('https://learn.acme.test/verify?code=7KQM-4XH2');
    expect(data.status).toBe('valid');
    expect(data.certificateId).toBe('N° 0001');
  });

  it('stamps a revoked or expired certificate', async () => {
    const revoked = await assembleLearningPathCertificateRender(
      'path-1',
      'student-1',
      {},
      { ...issuedRow, revokedAt: '2026-02-01T00:00:00.000Z' }
    );
    const expired = await assembleLearningPathCertificateRender(
      'path-1',
      'student-1',
      {},
      { ...issuedRow, expiresAt: '2026-01-02T00:00:00.000Z' }
    );

    expect(revoked.data.status).toBe('revoked');
    expect(expired.data.status).toBe('expired');
  });

  it('omits the code and url when a legacy row has no verify code', async () => {
    const { data } = await assembleLearningPathCertificateRender(
      'path-1',
      'student-1',
      {},
      {
        ...issuedRow,
        verifyCode: null
      }
    );

    expect(data.verifyCode).toBeNull();
    expect(data.verifyUrl).toBeNull();
  });

  it('prints a sample code in the owner preview and never reads an issued record', async () => {
    const { data } = await assembleLearningPathOwnerPreviewRender('path-1', 'tutor-1', {});

    expect(data.verifyCode).toBe('ABCD-EF01');
    expect(data.status).toBe('valid');
    expect(mocks.getLearningPathCertificate).not.toHaveBeenCalled();
  });
});

describe('learning path certificate download issuance', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.resolveLearningPath.mockResolvedValue(path);
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'member-1', status: 'COMPLETED', removedAt: null });
    mocks.getActiveOrganizationMemberIdByOrgAndProfile.mockResolvedValue('org-member-1');
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
  });

  it('returns the existing certificate without issuing another', async () => {
    mocks.getLearningPathCertificate.mockResolvedValue(issuedRow);

    const issued = await assertLearningPathCertificateDownloadAllowed('path-1', 'student-1');

    expect(issued.verifyCode).toBe('7KQM4XH2');
    expect(mocks.issueLearningPathCertificate).not.toHaveBeenCalled();
  });

  it('issues the certificate lazily for an eligible completed member who has none', async () => {
    mocks.getLearningPathCertificate.mockResolvedValue(null);
    mocks.issueLearningPathCertificate.mockResolvedValue(issuedRow);

    const issued = await assertLearningPathCertificateDownloadAllowed('path-1', 'student-1');

    expect(mocks.issueLearningPathCertificate).toHaveBeenCalledWith({
      learningPathId: 'path-1',
      learningPathMemberId: 'member-1',
      profileId: 'student-1',
      idFormat: undefined,
      expiresAfterMonths: 12
    });
    expect(issued.verifyCode).toBe('7KQM4XH2');
  });

  it('does not issue when the plan disables certificates', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);

    await expect(assertLearningPathCertificateDownloadAllowed('path-1', 'student-1')).rejects.toMatchObject({
      statusCode: 403
    });
    expect(mocks.issueLearningPathCertificate).not.toHaveBeenCalled();
  });
});
