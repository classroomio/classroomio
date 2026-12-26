import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createMediaJob: vi.fn(),
  getAssetById: vi.fn(),
  getMediaJobById: vi.fn(),
  hasActiveMediaJobForAsset: vi.fn(),
  lockAssetMediaJobs: vi.fn(),
  transaction: vi.fn(),
  isRedisConfigured: vi.fn(() => false),
  logRedisUnavailableOnce: vi.fn(),
  assertCanStartTranscription: vi.fn(),
  getOrganizationTranscriptionEnabled: vi.fn(),
  enqueueLessonVideoPipeline: vi.fn(),
  updateMediaJob: vi.fn()
}));

vi.mock('@cio/core/services/transcription/transcription-minutes', () => ({
  assertCanStartTranscription: mocks.assertCanStartTranscription
}));

vi.mock('@cio/db/queries', () => ({
  createMediaJob: mocks.createMediaJob,
  getMediaJobById: mocks.getMediaJobById,
  hasActiveMediaJobForAsset: mocks.hasActiveMediaJobForAsset,
  getOrganizationTranscriptionEnabled: mocks.getOrganizationTranscriptionEnabled,
  lockAssetMediaJobs: mocks.lockAssetMediaJobs,
  updateMediaJob: mocks.updateMediaJob
}));

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: mocks.transaction }
}));

vi.mock('@cio/db/queries/assets', () => ({
  getAssetById: mocks.getAssetById
}));

vi.mock('@cio/jobs', () => ({
  isRedisConfigured: mocks.isRedisConfigured,
  enqueueLessonVideoPipeline: mocks.enqueueLessonVideoPipeline
}));

vi.mock('@cio/core/utils/redis/redis', () => ({
  logRedisUnavailableOnce: mocks.logRedisUnavailableOnce
}));

import { getMediaJobEnvelope, startMediaJob, startTranscriptionOnlyMediaJob } from '@api/services/jobs/media-jobs';
import {
  getMediaJobEnvelope as getCoreMediaJobEnvelope,
  startMediaJob as startCoreMediaJob,
  startTranscriptionOnlyMediaJob as startCoreTranscriptionOnlyMediaJob
} from '@cio/core/services/jobs/media-jobs';

const organizationId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const assetId = 'd7efc006-e133-4aee-9944-0bce676407bc';

describe.each([
  {
    name: 'API service',
    start: startMediaJob,
    startTranscriptionOnly: startTranscriptionOnlyMediaJob,
    getEnvelope: getMediaJobEnvelope
  },
  {
    name: 'core service',
    start: startCoreMediaJob,
    startTranscriptionOnly: startCoreTranscriptionOnlyMediaJob,
    getEnvelope: getCoreMediaJobEnvelope
  }
])('$name media job transcription intent', ({ start, startTranscriptionOnly, getEnvelope }) => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (run: (tx: object) => unknown) => run({ id: 'tx' }));
    mocks.createMediaJob.mockImplementation(async (values: Record<string, unknown>) => ({
      ...values,
      id: 'job-1',
      createdAt: '2026-11-08T00:00:00.000Z',
      updatedAt: '2026-11-08T00:00:00.000Z'
    }));
    mocks.getAssetById.mockResolvedValue({
      organizationId,
      kind: 'video',
      provider: 'upload',
      storageKey: 'video.mp4'
    });
    mocks.hasActiveMediaJobForAsset.mockResolvedValue(false);
    mocks.isRedisConfigured.mockReturnValue(false);
    mocks.getOrganizationTranscriptionEnabled.mockResolvedValue(false);
    mocks.updateMediaJob.mockImplementation(async (_id: string, patch: Record<string, unknown>) => ({
      id: 'job-1',
      jobIds: {},
      ...patch
    }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('never plans transcription for an upload pipeline while transcription is off for the organization', async () => {
    vi.stubEnv('ASSEMBLYAI_API_KEY', 'test-key');
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.getOrganizationTranscriptionEnabled.mockResolvedValue(false);
    mocks.enqueueLessonVideoPipeline.mockResolvedValue({
      rootJobId: 'root',
      jobIds: { 'generate-thumbnail': 'thumb' }
    });

    const job = await start({
      organizationId,
      assetId,
      storageKey: 'video.mp4',
      triggeredByProfileId: null
    });

    expect(mocks.enqueueLessonVideoPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ withTranscription: false })
    );
    expect(job.jobIds?.['transcribe-audio']).toBeUndefined();
  });

  it('plans transcription for an upload pipeline once the organization turns it on', async () => {
    vi.stubEnv('ASSEMBLYAI_API_KEY', 'test-key');
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.getOrganizationTranscriptionEnabled.mockResolvedValue(true);
    mocks.enqueueLessonVideoPipeline.mockResolvedValue({
      rootJobId: 'root',
      jobIds: { 'transcribe-audio': 'transcribe', 'extract-audio': 'extract' }
    });

    const job = await start({
      organizationId,
      assetId,
      storageKey: 'video.mp4',
      triggeredByProfileId: null
    });

    expect(mocks.enqueueLessonVideoPipeline).toHaveBeenCalledWith(expect.objectContaining({ withTranscription: true }));
    expect(job.jobIds?.['transcribe-audio']).toBe('transcribe');
  });

  it('never plans transcription when the transcription provider is not configured', async () => {
    vi.stubEnv('ASSEMBLYAI_API_KEY', '');
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.getOrganizationTranscriptionEnabled.mockResolvedValue(true);
    mocks.enqueueLessonVideoPipeline.mockResolvedValue({ rootJobId: 'root', jobIds: {} });

    await start({ organizationId, assetId, storageKey: 'video.mp4', triggeredByProfileId: null });

    expect(mocks.enqueueLessonVideoPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ withTranscription: false })
    );
  });

  it('reports manual transcription intent before queue ids are assigned', async () => {
    vi.stubEnv('ASSEMBLYAI_API_KEY', 'test-key');

    const job = await startTranscriptionOnly({ organizationId, assetId, triggeredByProfileId: null });
    mocks.getMediaJobById.mockResolvedValue(job);

    const envelope = await getEnvelope(job.id, organizationId);

    expect(envelope.job.transcriptionPlanned).toBe(true);
    expect(job.jobIds?.['transcribe-audio']).toBe('');
    expect(mocks.assertCanStartTranscription).toHaveBeenCalledWith(organizationId, undefined, { id: 'tx' });
  });

  it('creates no job when the organization cannot transcribe', async () => {
    vi.stubEnv('ASSEMBLYAI_API_KEY', 'test-key');
    mocks.assertCanStartTranscription.mockRejectedValueOnce(new Error('TRANSCRIPTION_DISABLED'));

    await expect(startTranscriptionOnly({ organizationId, assetId, triggeredByProfileId: null })).rejects.toThrow(
      'TRANSCRIPTION_DISABLED'
    );
    expect(mocks.createMediaJob).not.toHaveBeenCalled();
  });
});
