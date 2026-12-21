import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCodes } from '@cio/utils/errors';

const mocks = vi.hoisted(() => ({
  createMediaJob: vi.fn(),
  getAssetById: vi.fn(),
  hasActiveMediaJobForAsset: vi.fn(),
  listLatestMediaJobsByAsset: vi.fn(async (): Promise<Array<Record<string, unknown>>> => []),
  lockAssetMediaJobs: vi.fn(),
  transaction: vi.fn(),
  updateMediaJob: vi.fn(),
  isRedisConfigured: vi.fn(() => false),
  getActiveOrganizationPlan: vi.fn()
}));

vi.mock('@cio/core/config/env', () => ({ env: { PUBLIC_IS_SELFHOSTED: 'false' } }));
vi.mock('@cio/db/queries/organization', () => ({ getActiveOrganizationPlan: mocks.getActiveOrganizationPlan }));

vi.mock('@cio/db/queries', () => ({
  createMediaJob: mocks.createMediaJob,
  hasActiveMediaJobForAsset: mocks.hasActiveMediaJobForAsset,
  listLatestMediaJobsByAsset: mocks.listLatestMediaJobsByAsset,
  lockAssetMediaJobs: mocks.lockAssetMediaJobs,
  updateMediaJob: mocks.updateMediaJob
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: mocks.transaction } }));
vi.mock('@cio/db/queries/assets', () => ({ getAssetById: mocks.getAssetById }));
vi.mock('@cio/jobs', () => ({ isRedisConfigured: mocks.isRedisConfigured }));
vi.mock('@cio/core/utils/redis/redis', () => ({ logRedisUnavailableOnce: vi.fn() }));
vi.mock('@cio/core/services/transcription/transcription-minutes', () => ({ assertCanStartTranscription: vi.fn() }));

import { PLAN } from '@cio/utils/plans';
import {
  startMediaJob,
  startThumbnailRegenJob,
  startTranscriptionOnlyMediaJob
} from '@cio/core/services/jobs/media-jobs';

const organizationId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const assetId = 'd7efc006-e133-4aee-9944-0bce676407bc';
const input = { organizationId, assetId, storageKey: 'video.mp4', triggeredByProfileId: null };

describe('media job admission', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('ASSEMBLYAI_API_KEY', 'test-key');
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: PLAN.GROWTH });
    mocks.transaction.mockImplementation(async (run: (tx: object) => unknown) => run({ id: 'tx' }));
    mocks.getAssetById.mockResolvedValue({
      organizationId,
      kind: 'video',
      provider: 'upload',
      storageKey: 'video.mp4'
    });
    mocks.createMediaJob.mockImplementation(async (values: Record<string, unknown>) => ({ ...values, id: 'job-1' }));
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    { name: 'transcription', start: startTranscriptionOnlyMediaJob },
    { name: 'thumbnail regen', start: startThumbnailRegenJob },
    { name: 'full pipeline', start: startMediaJob }
  ])('$name reports CONFLICT when the asset already has an active job', async ({ start }) => {
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(true);

    await expect(start(input)).rejects.toMatchObject({ code: ErrorCodes.CONFLICT, statusCode: 409 });
    expect(mocks.createMediaJob).not.toHaveBeenCalled();
  });

  it('lets only one caller resume a stale queued pipeline row whose flow was never submitted', async () => {
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(true);
    const staleJob = {
      id: 'job-stale',
      kind: 'pipeline',
      status: 'queued',
      rootJobId: null,
      updatedAt: new Date(Date.now() - 120_000).toISOString()
    };
    mocks.listLatestMediaJobsByAsset.mockResolvedValue([staleJob]);
    mocks.updateMediaJob.mockImplementation(async () => {
      const claimed = { ...staleJob, updatedAt: new Date().toISOString() };
      mocks.listLatestMediaJobsByAsset.mockResolvedValue([claimed]);

      return claimed;
    });

    const result = await startMediaJob(input);

    expect(result.id).toBe('job-stale');
    expect(mocks.updateMediaJob).toHaveBeenCalledWith('job-stale', {}, { id: 'tx' });
    expect(mocks.createMediaJob).not.toHaveBeenCalled();
    await expect(startMediaJob(input)).rejects.toMatchObject({ code: ErrorCodes.CONFLICT, statusCode: 409 });
  });

  it('marks the rows it creates with their kind', async () => {
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(false);

    await startTranscriptionOnlyMediaJob(input);
    await startThumbnailRegenJob(input);

    const kinds = mocks.createMediaJob.mock.calls.map(([values]) => values.kind);
    expect(kinds).toEqual(['transcription', 'thumbnail']);
  });

  it('full pipeline admission is serialized per asset, same as thumbnail regen and transcription', async () => {
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(false);

    await startMediaJob(input);

    expect(mocks.lockAssetMediaJobs).toHaveBeenCalledWith(assetId, { id: 'tx' });
    expect(mocks.hasActiveMediaJobForAsset).toHaveBeenCalledWith(assetId, organizationId, { dbClient: { id: 'tx' } });
    expect(mocks.createMediaJob).toHaveBeenCalledTimes(1);
  });
});
