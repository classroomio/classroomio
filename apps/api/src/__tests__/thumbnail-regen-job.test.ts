import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createMediaJob: vi.fn(),
  updateMediaJob: vi.fn(),
  getAssetById: vi.fn(),
  hasActiveMediaJobForAsset: vi.fn(),
  lockAssetMediaJobs: vi.fn(),
  lockOrgMediaJobs: vi.fn(),
  countActiveMediaJobsForOrg: vi.fn(),
  transaction: vi.fn(),
  enqueueGenerateThumbnailOnly: vi.fn(),
  isRedisConfigured: vi.fn(() => true),
  logRedisUnavailableOnce: vi.fn(),
  getActiveOrganizationPlan: vi.fn(),
  env: { PUBLIC_IS_SELFHOSTED: 'false' }
}));

vi.mock('@cio/core/config/env', () => ({ env: mocks.env }));

vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: mocks.getActiveOrganizationPlan
}));

vi.mock('@cio/db/queries', () => ({
  createMediaJob: mocks.createMediaJob,
  updateMediaJob: mocks.updateMediaJob,
  hasActiveMediaJobForAsset: mocks.hasActiveMediaJobForAsset,
  lockAssetMediaJobs: mocks.lockAssetMediaJobs,
  lockOrgMediaJobs: mocks.lockOrgMediaJobs,
  countActiveMediaJobsForOrg: mocks.countActiveMediaJobsForOrg
}));

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: mocks.transaction }
}));

vi.mock('@cio/db/queries/assets', () => ({
  getAssetById: mocks.getAssetById
}));

vi.mock('@cio/jobs', () => ({
  enqueueGenerateThumbnailOnly: mocks.enqueueGenerateThumbnailOnly,
  isRedisConfigured: mocks.isRedisConfigured
}));

vi.mock('@cio/core/utils/redis/redis', () => ({
  logRedisUnavailableOnce: mocks.logRedisUnavailableOnce
}));

import { startThumbnailRegenJob } from '@cio/core/services/jobs/media-jobs';
import { PLAN } from '@cio/utils/plans';
import { regeneratePublicApiAssetThumbnailsService } from '@api/services/v1/media/thumbnails';

const organizationId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const assetId = 'd7efc006-e133-4aee-9944-0bce676407bc';

function asset(overrides: Record<string, unknown> = {}) {
  return {
    id: assetId,
    organizationId,
    kind: 'video',
    provider: 'upload',
    storageKey: null,
    hlsManifestKey: null,
    metadata: null,
    ...overrides
  };
}

const input = { organizationId, assetId, triggeredByProfileId: null };

describe('startThumbnailRegenJob', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: PLAN.GROWTH });
    mocks.transaction.mockImplementation(async (run: (tx: object) => unknown) => run({ id: 'tx' }));
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(false);
    mocks.countActiveMediaJobsForOrg.mockResolvedValue(0);
    mocks.createMediaJob.mockResolvedValue({ id: 'job-1' });
    mocks.updateMediaJob.mockImplementation(async (id: string, patch: object) => ({ id, ...patch }));
    mocks.enqueueGenerateThumbnailOnly.mockResolvedValue({ rootJobId: 'root', jobIds: ['root'] });
  });

  it('cuts frames from the uploaded file when there is one', async () => {
    mocks.getAssetById.mockResolvedValue(asset({ storageKey: 'org/source.mp4' }));

    await startThumbnailRegenJob(input);

    expect(mocks.enqueueGenerateThumbnailOnly).toHaveBeenCalledWith(
      expect.objectContaining({ assetId, storageKey: 'org/source.mp4' })
    );
  });

  it('cuts frames from the lowest HLS rendition of an HLS-only upload', async () => {
    mocks.getAssetById.mockResolvedValue(
      asset({ hlsManifestKey: `${assetId}/master.m3u8`, metadata: { hlsRenditions: ['p360', 'p720'] } })
    );

    await startThumbnailRegenJob(input);

    expect(mocks.enqueueGenerateThumbnailOnly).toHaveBeenCalledWith(
      expect.objectContaining({ storageKey: `${assetId}/p360/playlist.m3u8` })
    );
  });

  it.each([
    ['a YouTube video', { provider: 'youtube' }],
    ['an upload with no source object', {}]
  ])('rejects %s with the thumbnail error code and creates no job', async (_name, overrides) => {
    mocks.getAssetById.mockResolvedValue(asset(overrides));

    await expect(startThumbnailRegenJob(input)).rejects.toMatchObject({ code: 'ASSET_NOT_THUMBNAILABLE' });
    expect(mocks.createMediaJob).not.toHaveBeenCalled();
  });

  it('rejects an asset of another organization as not found', async () => {
    mocks.getAssetById.mockResolvedValue(asset({ organizationId: 'other-org', storageKey: 'k' }));

    await expect(startThumbnailRegenJob(input)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('checks for an active job and creates the job inside one locked transaction', async () => {
    mocks.getAssetById.mockResolvedValue(asset({ storageKey: 'org/source.mp4' }));

    await startThumbnailRegenJob(input);

    const tx = { id: 'tx' };
    expect(mocks.lockOrgMediaJobs).toHaveBeenCalledWith(organizationId, tx);
    expect(mocks.countActiveMediaJobsForOrg).toHaveBeenCalledWith(organizationId, { dbClient: tx });
    expect(mocks.lockAssetMediaJobs).toHaveBeenCalledWith(assetId, tx);
    expect(mocks.hasActiveMediaJobForAsset).toHaveBeenCalledWith(assetId, organizationId, { dbClient: tx });
    expect(mocks.createMediaJob).toHaveBeenCalledWith(expect.objectContaining({ assetId }), tx);
    expect(mocks.lockOrgMediaJobs.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.lockAssetMediaJobs.mock.invocationCallOrder[0]
    );
    expect(mocks.lockAssetMediaJobs.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.hasActiveMediaJobForAsset.mock.invocationCallOrder[0]
    );
  });

  it('answers 409 and enqueues nothing while a job is active', async () => {
    mocks.getAssetById.mockResolvedValue(asset({ storageKey: 'org/source.mp4' }));
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(true);

    await expect(startThumbnailRegenJob(input)).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.createMediaJob).not.toHaveBeenCalled();
    expect(mocks.enqueueGenerateThumbnailOnly).not.toHaveBeenCalled();
  });

  it('answers 429 and creates no job when the organization is at its concurrent media-job cap', async () => {
    mocks.getAssetById.mockResolvedValue(asset({ storageKey: 'org/source.mp4' }));
    mocks.countActiveMediaJobsForOrg.mockResolvedValue(1);

    await expect(startThumbnailRegenJob(input)).rejects.toMatchObject({
      statusCode: 429,
      code: 'ORG_MEDIA_JOB_LIMIT_REACHED'
    });
    expect(mocks.lockAssetMediaJobs).not.toHaveBeenCalled();
    expect(mocks.createMediaJob).not.toHaveBeenCalled();
    expect(mocks.enqueueGenerateThumbnailOnly).not.toHaveBeenCalled();
  });

  it.each([PLAN.BASIC, PLAN.STARTER, PLAN.EARLY_ADOPTER])(
    'answers 403 UPGRADE_REQUIRED on %s and creates no job',
    async (planName) => {
      mocks.getActiveOrganizationPlan.mockResolvedValue({ planName });
      mocks.getAssetById.mockResolvedValue(asset({ storageKey: 'org/source.mp4' }));

      await expect(startThumbnailRegenJob(input)).rejects.toMatchObject({
        statusCode: 403,
        code: 'UPGRADE_REQUIRED',
        field: 'videoThumbnailRegeneration'
      });
      expect(mocks.getActiveOrganizationPlan).toHaveBeenCalledWith(organizationId, expect.anything());
      expect(mocks.createMediaJob).not.toHaveBeenCalled();
      expect(mocks.enqueueGenerateThumbnailOnly).not.toHaveBeenCalled();
    }
  );

  it.each([PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE])('starts the job on %s', async (planName) => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName });
    mocks.getAssetById.mockResolvedValue(asset({ storageKey: 'org/source.mp4' }));

    await startThumbnailRegenJob(input);

    expect(mocks.createMediaJob).toHaveBeenCalled();
  });

  it('does not plan-gate self-hosted deployments', async () => {
    mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: PLAN.STARTER });
    mocks.getAssetById.mockResolvedValue(asset({ storageKey: 'org/source.mp4' }));

    await startThumbnailRegenJob(input);

    expect(mocks.getActiveOrganizationPlan).not.toHaveBeenCalled();
    expect(mocks.createMediaJob).toHaveBeenCalled();
  });
});

describe('POST /public-api/v1/assets/:assetId/thumbnails/regenerate service', () => {
  const actorId = 'f3b1f6d2-5f1e-4f0b-9a37-0d6b9a8c2e11';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
    mocks.transaction.mockImplementation(async (run: (tx: object) => unknown) => run({ id: 'tx' }));
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(false);
    mocks.countActiveMediaJobsForOrg.mockResolvedValue(0);
    mocks.createMediaJob.mockResolvedValue({ id: 'job-1', status: 'queued' });
    mocks.updateMediaJob.mockImplementation(async (id: string, patch: object) => ({ id, status: 'queued', ...patch }));
    mocks.enqueueGenerateThumbnailOnly.mockResolvedValue({ rootJobId: 'root', jobIds: ['root'] });
    mocks.getAssetById.mockResolvedValue(asset({ storageKey: 'org/source.mp4' }));
  });

  it.each([PLAN.STARTER, PLAN.EARLY_ADOPTER])(
    'rejects a %s organization with 403 UPGRADE_REQUIRED',
    async (planName) => {
      mocks.getActiveOrganizationPlan.mockResolvedValue({ planName });

      await expect(regeneratePublicApiAssetThumbnailsService(organizationId, actorId, assetId)).rejects.toMatchObject({
        statusCode: 403,
        code: 'UPGRADE_REQUIRED'
      });
      expect(mocks.createMediaJob).not.toHaveBeenCalled();
    }
  );

  it('starts the job for a Growth organization', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: PLAN.GROWTH });

    await expect(regeneratePublicApiAssetThumbnailsService(organizationId, actorId, assetId)).resolves.toEqual({
      jobId: 'job-1',
      status: 'queued'
    });
  });
});
