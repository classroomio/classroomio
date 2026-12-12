import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createMediaJob: vi.fn(),
  updateMediaJob: vi.fn(),
  getAssetById: vi.fn(),
  hasActiveMediaJobForAsset: vi.fn(),
  enqueueGenerateThumbnailOnly: vi.fn(),
  isRedisConfigured: vi.fn(() => true),
  logRedisUnavailableOnce: vi.fn()
}));

vi.mock('@cio/db/queries', () => ({
  createMediaJob: mocks.createMediaJob,
  updateMediaJob: mocks.updateMediaJob,
  hasActiveMediaJobForAsset: mocks.hasActiveMediaJobForAsset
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
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(false);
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
});
