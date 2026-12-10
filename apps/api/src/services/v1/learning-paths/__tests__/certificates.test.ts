import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveManagedLearningPath: vi.fn(),
  listLearningPathCertificatesService: vi.fn(),
  getPathCertificateDetails: vi.fn(),
  revokePathCertificate: vi.fn(),
  reinstatePathCertificate: vi.fn(),
  updatePathCertificateMetadata: vi.fn(),
  getOrganizationById: vi.fn()
}));

vi.mock('../members', () => ({ resolveManagedLearningPath: mocks.resolveManagedLearningPath }));
vi.mock('@cio/db/queries', () => ({ getOrganizationById: mocks.getOrganizationById }));
vi.mock('@api/services/learning-path/certificate', () => ({
  assembleLearningPathMemberCertificateRender: vi.fn(),
  listLearningPathCertificatesService: mocks.listLearningPathCertificatesService
}));
vi.mock('@api/services/learning-path/certificate-manage', () => ({
  getPathCertificateDetails: mocks.getPathCertificateDetails,
  revokePathCertificate: mocks.revokePathCertificate,
  reinstatePathCertificate: mocks.reinstatePathCertificate,
  updatePathCertificateMetadata: mocks.updatePathCertificateMetadata
}));
vi.mock('@api/utils/certificate', () => ({ generateCertificatePdf: vi.fn(), generateCertificatePng: vi.fn() }));

import {
  getPublicApiLearningPathCertificateDetailsService,
  listPublicApiLearningPathCertificatesService,
  reinstatePublicApiLearningPathCertificateService,
  revokePublicApiLearningPathCertificateService,
  updatePublicApiLearningPathCertificateMetadataService
} from '../certificates';

const ORG_ID = 'org-1';
const PATH_PARAMS = { pathId: 'AbCd1234', certificateId: '55555555-5555-4555-8555-555555555555' };
const MANAGED = { actorId: 'actor-1', orgRoles: { 'org-1': 1 }, path: { id: 'path-1', name: 'Path' } };
const ORGANIZATION = { siteName: 'acme', customDomain: null, isCustomDomainVerified: null };
const PAST = '2020-01-01T00:00:00.000Z';
const FUTURE = '2999-01-01T00:00:00.000Z';

describe('public API learning path certificates', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.resolveManagedLearningPath.mockResolvedValue(MANAGED);
    mocks.getOrganizationById.mockResolvedValue(ORGANIZATION);
  });

  it('lists certificates with a derived status and a verify URL on the organization host', async () => {
    const base = {
      memberId: 'member',
      profileId: 'profile',
      fullname: 'Ada',
      email: 'ada@example.com',
      certificateId: 'CERT',
      issuedAt: '2026-01-01T00:00:00.000Z',
      status: 'valid'
    };
    mocks.listLearningPathCertificatesService.mockResolvedValue({
      items: [
        { ...base, id: 'valid', verifyCode: 'ABCD2345', expiresAt: FUTURE, revokedAt: null },
        { ...base, id: 'expired', verifyCode: 'EFGH2345', expiresAt: PAST, revokedAt: null },
        { ...base, id: 'revoked', verifyCode: null, expiresAt: null, revokedAt: PAST, status: 'revoked' }
      ],
      pagination: { page: 1, limit: 20, total: 3, totalPages: 1 }
    });

    const result = await listPublicApiLearningPathCertificatesService(
      ORG_ID,
      'actor-1',
      { pathId: 'AbCd1234' },
      { page: 1, limit: 20 }
    );

    expect(result.items.map((item) => item.status)).toEqual(['valid', 'expired', 'revoked']);
    expect(result.items[0].verifyCode).toBe('ABCD-2345');
    expect(result.items[0].verifyUrl).toContain('/verify?code=ABCD-2345');
    expect(result.items[2].verifyCode).toBeNull();
    expect(result.items[2].verifyUrl).toBeNull();
  });

  it('never lists without resolving the path as one the caller manages', async () => {
    mocks.resolveManagedLearningPath.mockRejectedValue(new Error('forbidden'));

    await expect(
      listPublicApiLearningPathCertificatesService(ORG_ID, 'actor-1', { pathId: 'AbCd1234' }, { page: 1, limit: 20 })
    ).rejects.toThrow('forbidden');
    expect(mocks.listLearningPathCertificatesService).not.toHaveBeenCalled();
  });

  it('returns details with the history and a null metadata when none is set', async () => {
    mocks.getPathCertificateDetails.mockResolvedValue({
      certificate: {
        id: PATH_PARAMS.certificateId,
        certificateId: 'CERT',
        learningPathId: 'path-1',
        profileId: 'profile',
        verifyCode: 'ABCD2345',
        issuedAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
        revokedAt: PAST,
        metadata: {}
      },
      events: [
        { id: 'e1', action: 'revoked', actorId: 'actor-1', actorName: 'Ada', reason: 'Mistake', createdAt: PAST }
      ],
      profile: { id: 'profile', fullname: 'Grace', email: 'grace@example.com' },
      learningPath: { id: 'path-1', title: 'Path' }
    });

    const result = await getPublicApiLearningPathCertificateDetailsService(ORG_ID, 'actor-1', PATH_PARAMS);

    expect(result.status).toBe('revoked');
    expect(result.fullname).toBe('Grace');
    expect(result.events).toEqual([
      { action: 'revoked', actorId: 'actor-1', actorName: 'Ada', reason: 'Mistake', createdAt: PAST }
    ]);
    expect(mocks.getPathCertificateDetails).toHaveBeenCalledWith(
      'path-1',
      PATH_PARAMS.certificateId,
      'actor-1',
      MANAGED.orgRoles
    );
  });

  it('revokes as the resolved actor and reports the derived status', async () => {
    mocks.revokePathCertificate.mockResolvedValue({
      id: PATH_PARAMS.certificateId,
      revokedAt: PAST,
      expiresAt: null,
      metadata: {}
    });

    const result = await revokePublicApiLearningPathCertificateService(ORG_ID, 'actor-1', PATH_PARAMS, {
      reason: 'Issued by mistake'
    });

    expect(result).toEqual({
      certificateId: PATH_PARAMS.certificateId,
      status: 'revoked',
      revokedAt: PAST,
      metadata: {}
    });
    expect(mocks.revokePathCertificate).toHaveBeenCalledWith(
      'path-1',
      PATH_PARAMS.certificateId,
      'actor-1',
      MANAGED.orgRoles,
      { reason: 'Issued by mistake' }
    );
  });

  it('reinstates and saves metadata through the manage service with the resolved path id', async () => {
    mocks.reinstatePathCertificate.mockResolvedValue({
      id: PATH_PARAMS.certificateId,
      revokedAt: null,
      expiresAt: FUTURE,
      metadata: null
    });
    mocks.updatePathCertificateMetadata.mockResolvedValue({
      id: PATH_PARAMS.certificateId,
      revokedAt: null,
      expiresAt: FUTURE,
      metadata: { cohort: '2026' }
    });

    const reinstated = await reinstatePublicApiLearningPathCertificateService(ORG_ID, 'actor-1', PATH_PARAMS);
    const updated = await updatePublicApiLearningPathCertificateMetadataService(ORG_ID, 'actor-1', PATH_PARAMS, {
      metadata: { cohort: '2026' }
    });

    expect(reinstated.status).toBe('valid');
    expect(updated.metadata).toEqual({ cohort: '2026' });
    expect(mocks.updatePathCertificateMetadata).toHaveBeenCalledWith(
      'path-1',
      PATH_PARAMS.certificateId,
      'actor-1',
      MANAGED.orgRoles,
      { cohort: '2026' }
    );
  });
});
