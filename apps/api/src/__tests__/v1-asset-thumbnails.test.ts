import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAssetById: vi.fn(),
  selectAssetThumbnailService: vi.fn(),
  startThumbnailRegenJob: vi.fn()
}));

vi.mock('@cio/db/queries/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, getAssetById: mocks.getAssetById };
});

vi.mock('@cio/core/services/assets/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, selectAssetThumbnailService: mocks.selectAssetThumbnailService };
});

vi.mock('@cio/core/services/jobs/media-jobs', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, startThumbnailRegenJob: mocks.startThumbnailRegenJob };
});

import {
  getPublicApiAssetThumbnailsService,
  regeneratePublicApiAssetThumbnailsService,
  selectPublicApiAssetThumbnailService
} from '@api/services/v1/media/thumbnails';

const orgId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const assetId = 'd7efc006-e133-4aee-9944-0bce676407bc';

function asset(overrides: Record<string, unknown> = {}) {
  return {
    id: assetId,
    organizationId: orgId,
    kind: 'video',
    provider: 'upload',
    storageKey: 'org/source.mp4',
    hlsManifestKey: null,
    metadata: null,
    thumbnailUrl: 'https://media.example.com/t1.jpg',
    thumbnailCandidates: ['https://media.example.com/t1.jpg', 'https://media.example.com/t2.jpg'],
    ...overrides
  };
}

describe('v1 asset thumbnails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAssetById.mockResolvedValue(asset());
  });

  it('reads the current thumbnail and candidates, scoped to the key organization', async () => {
    const result = await getPublicApiAssetThumbnailsService(orgId, assetId);

    expect(mocks.getAssetById).toHaveBeenCalledWith(assetId, orgId);
    expect(result).toEqual({
      assetId,
      thumbnailUrl: 'https://media.example.com/t1.jpg',
      candidates: ['https://media.example.com/t1.jpg', 'https://media.example.com/t2.jpg'],
      canRegenerate: true
    });
  });

  it('says a YouTube video cannot be regenerated', async () => {
    mocks.getAssetById.mockResolvedValue(asset({ provider: 'youtube', storageKey: null }));

    expect((await getPublicApiAssetThumbnailsService(orgId, assetId)).canRegenerate).toBe(false);
  });

  it('does not find an asset of another organization or one that is not a video', async () => {
    mocks.getAssetById.mockResolvedValue(null);
    await expect(getPublicApiAssetThumbnailsService(orgId, assetId)).rejects.toMatchObject({ statusCode: 404 });

    mocks.getAssetById.mockResolvedValue(asset({ kind: 'document' }));
    await expect(getPublicApiAssetThumbnailsService(orgId, assetId)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('selects through the shared service with the key organization, never one from the request', async () => {
    mocks.selectAssetThumbnailService.mockResolvedValue(asset({ thumbnailUrl: 'https://media.example.com/t2.jpg' }));

    const result = await selectPublicApiAssetThumbnailService(orgId, assetId, 'https://media.example.com/t2.jpg');

    expect(mocks.selectAssetThumbnailService).toHaveBeenCalledWith(orgId, assetId, 'https://media.example.com/t2.jpg');
    expect(result.thumbnailUrl).toBe('https://media.example.com/t2.jpg');
  });

  it('does not select a thumbnail on an asset that is not found', async () => {
    mocks.getAssetById.mockResolvedValue(null);

    await expect(selectPublicApiAssetThumbnailService(orgId, assetId, 'https://x/y.jpg')).rejects.toMatchObject({
      statusCode: 404
    });
    expect(mocks.selectAssetThumbnailService).not.toHaveBeenCalled();
  });

  it('starts regeneration as the key actor and returns the job', async () => {
    mocks.startThumbnailRegenJob.mockResolvedValue({ id: 'job-1', status: 'queued' });

    const result = await regeneratePublicApiAssetThumbnailsService(orgId, 'actor-1', assetId);

    expect(mocks.startThumbnailRegenJob).toHaveBeenCalledWith({
      organizationId: orgId,
      assetId,
      triggeredByProfileId: 'actor-1'
    });
    expect(result).toEqual({ jobId: 'job-1', status: 'queued' });
  });

  it('refuses to regenerate without an automation actor', async () => {
    await expect(regeneratePublicApiAssetThumbnailsService(orgId, null, assetId)).rejects.toMatchObject({
      statusCode: 401
    });
    expect(mocks.startThumbnailRegenJob).not.toHaveBeenCalled();
  });
});
