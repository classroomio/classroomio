import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCodes } from '@cio/utils/errors';

const mocks = vi.hoisted(() => ({
  startMediaJob: vi.fn(),
  startTranscriptionOnlyMediaJob: vi.fn(),
  enqueueAdmitMediaJob: vi.fn(),
  enqueueAssetStorageCleanup: vi.fn(),
  flowAdd: vi.fn(),
  isRedisConfigured: vi.fn(),
  recordDeadLetterJob: vi.fn(),
  deleteFromS3: vi.fn(),
  abortUnfinishedVideoUploads: vi.fn()
}));

vi.mock('@cio/core/services/jobs/media-jobs', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return {
    ...actual,
    startMediaJob: mocks.startMediaJob,
    startTranscriptionOnlyMediaJob: mocks.startTranscriptionOnlyMediaJob
  };
});

vi.mock('@cio/jobs', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return {
    ...actual,
    enqueueAdmitMediaJob: mocks.enqueueAdmitMediaJob,
    enqueueAssetStorageCleanup: mocks.enqueueAssetStorageCleanup,
    isRedisConfigured: mocks.isRedisConfigured
  };
});

vi.mock('../../../../packages/jobs/src/queues/factories', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, getFlowProducer: () => ({ add: mocks.flowAdd }) };
});

vi.mock('@cio/core/utils/s3', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return {
    ...actual,
    deleteFromS3: mocks.deleteFromS3,
    abortUnfinishedVideoUploads: mocks.abortUnfinishedVideoUploads
  };
});

vi.mock('@cio/db/queries', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, recordDeadLetterJob: mocks.recordDeadLetterJob };
});

import {
  enqueueAudioTranscriptionForAsset,
  enqueueMediaPostProcessingForAsset,
  purgeAssetStorage,
  queueAssetStorageCleanup
} from '@cio/core/services/assets/assets';
import { enqueueLessonVideoPipeline } from '@cio/jobs/enqueue';

const organizationId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const assetId = 'd7efc006-e133-4aee-9944-0bce676407bc';
const storageKey = `${assetId}/source.mp4`;
const triggeredByProfileId = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';

const input = { organizationId, assetId, storageKey, triggeredByProfileId };

describe('enqueueMediaPostProcessingForAsset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Pin an absent-key baseline so a developer's local ASSEMBLYAI_API_KEY can't
    // flip `withTranscription` to true on the tests that expect false.
    vi.stubEnv('ASSEMBLYAI_API_KEY', '');
    mocks.startMediaJob.mockResolvedValue({ id: 'job-1' });
    mocks.enqueueAdmitMediaJob.mockResolvedValue('bullmq-job-1');
    mocks.recordDeadLetterJob.mockResolvedValue({ id: 'dlq-1' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('enqueues an admit-media-job retry instead of starting the job directly when Redis is configured', async () => {
    mocks.isRedisConfigured.mockReturnValue(true);

    await expect(enqueueMediaPostProcessingForAsset(input)).resolves.toBe(true);

    expect(mocks.enqueueAdmitMediaJob).toHaveBeenCalledWith({ ...input, withTranscription: false });
    expect(mocks.startMediaJob).not.toHaveBeenCalled();
    expect(mocks.recordDeadLetterJob).not.toHaveBeenCalled();
  });

  it('plans transcription when an AssemblyAI key is configured', async () => {
    mocks.isRedisConfigured.mockReturnValue(true);
    vi.stubEnv('ASSEMBLYAI_API_KEY', 'test-key');

    await expect(enqueueMediaPostProcessingForAsset(input)).resolves.toBe(true);

    expect(mocks.enqueueAdmitMediaJob).toHaveBeenCalledWith({ ...input, withTranscription: true });
  });

  it('falls back to starting the job directly when Redis is not configured', async () => {
    mocks.isRedisConfigured.mockReturnValue(false);

    await expect(enqueueMediaPostProcessingForAsset(input)).resolves.toBe(true);

    expect(mocks.startMediaJob).toHaveBeenCalledWith({ ...input, withTranscription: false });
    expect(mocks.enqueueAdmitMediaJob).not.toHaveBeenCalled();
    expect(mocks.recordDeadLetterJob).not.toHaveBeenCalled();
  });

  it('dead-letters when enqueueing the retry itself fails, without throwing', async () => {
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.enqueueAdmitMediaJob.mockRejectedValue(new Error('redis unreachable'));

    await expect(enqueueMediaPostProcessingForAsset(input)).resolves.toBe(false);

    expect(mocks.recordDeadLetterJob).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId,
        domain: 'media',
        error: expect.objectContaining({ code: ErrorCodes.INTERNAL_ERROR })
      })
    );
  });

  it('dead-letters when the direct no-Redis call fails (e.g. the organization is already at its cap)', async () => {
    mocks.isRedisConfigured.mockReturnValue(false);
    mocks.startMediaJob.mockRejectedValue(new Error('org at cap'));

    await expect(enqueueMediaPostProcessingForAsset(input)).resolves.toBe(false);

    expect(mocks.recordDeadLetterJob).toHaveBeenCalledOnce();
  });
});

describe('enqueueAudioTranscriptionForAsset', () => {
  const audioInput = { organizationId, assetId, audioKey: `${assetId}/audio/stream.m3u8`, triggeredByProfileId };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enqueueAdmitMediaJob.mockResolvedValue('bullmq-job-1');
    mocks.startTranscriptionOnlyMediaJob.mockResolvedValue({ id: 'job-1' });
    mocks.recordDeadLetterJob.mockResolvedValue({ id: 'dlq-1' });
  });

  it('goes through the admission retry queue instead of starting the job once and dropping a capacity rejection', async () => {
    mocks.isRedisConfigured.mockReturnValue(true);

    await enqueueAudioTranscriptionForAsset(audioInput);

    expect(mocks.enqueueAdmitMediaJob).toHaveBeenCalledWith(
      expect.objectContaining({ assetId, kind: 'transcription' })
    );
    expect(mocks.startTranscriptionOnlyMediaJob).not.toHaveBeenCalled();
  });

  it('dead-letters the admission when it cannot even be enqueued', async () => {
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.enqueueAdmitMediaJob.mockRejectedValue(new Error('redis down'));

    await enqueueAudioTranscriptionForAsset(audioInput);

    expect(mocks.recordDeadLetterJob).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId,
        jobName: 'admit-media-job',
        payload: expect.objectContaining({ assetId, kind: 'transcription' })
      })
    );
  });

  it('starts the job directly when Redis is not configured', async () => {
    mocks.isRedisConfigured.mockReturnValue(false);

    await enqueueAudioTranscriptionForAsset(audioInput);

    expect(mocks.startTranscriptionOnlyMediaJob).toHaveBeenCalledOnce();
    expect(mocks.enqueueAdmitMediaJob).not.toHaveBeenCalled();
  });
});

describe('purgeAssetStorage', () => {
  const leftovers = {
    organizationId,
    assetId,
    prefixes: [],
    keys: [{ bucket: 'videos', key: `${assetId}/import-run-1.mp4` }],
    unfinishedVideoUploadPrefixes: [`${assetId}/import-run-1`]
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deleteFromS3.mockResolvedValue({ success: true });
    mocks.abortUnfinishedVideoUploads.mockResolvedValue(undefined);
  });

  it('deletes the files an import left and aborts its unfinished uploads', async () => {
    await purgeAssetStorage(leftovers);

    expect(mocks.deleteFromS3).toHaveBeenCalledWith(
      { Bucket: 'videos', Key: `${assetId}/import-run-1.mp4` },
      expect.any(AbortSignal)
    );
    expect(mocks.abortUnfinishedVideoUploads).toHaveBeenCalledWith(`${assetId}/import-run-1`);
  });

  it('gives every delete a timeout so a storage service that stops answering cannot hold the worker', async () => {
    await purgeAssetStorage(leftovers);

    const signal = mocks.deleteFromS3.mock.calls[0][1] as AbortSignal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal.aborted).toBe(false);
  });

  it('fails when storage refuses either, so the job is retried', async () => {
    mocks.deleteFromS3.mockResolvedValueOnce({ success: false, error: 'storage busy' });
    await expect(purgeAssetStorage(leftovers)).rejects.toThrow('storage busy');

    mocks.abortUnfinishedVideoUploads.mockRejectedValueOnce(new Error('still busy'));
    await expect(purgeAssetStorage(leftovers)).rejects.toThrow('still busy');
  });
});

describe('queueAssetStorageCleanup', () => {
  const cleanup = {
    organizationId,
    assetId,
    prefixes: [],
    keys: [{ bucket: 'videos', key: `${assetId}/import-run-1.mp4` }],
    unfinishedVideoUploadPrefixes: [`${assetId}/import-run-1`]
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enqueueAssetStorageCleanup.mockResolvedValue('job-1');
    mocks.recordDeadLetterJob.mockResolvedValue({ id: 'dlq-1' });
  });

  it('queues the cleanup job', async () => {
    await queueAssetStorageCleanup(cleanup);

    expect(mocks.enqueueAssetStorageCleanup).toHaveBeenCalledWith(cleanup);
    expect(mocks.recordDeadLetterJob).not.toHaveBeenCalled();
  });

  it('keeps the files as a dead letter when the job cannot be queued', async () => {
    mocks.enqueueAssetStorageCleanup.mockRejectedValue(new Error('redis unreachable'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(queueAssetStorageCleanup(cleanup)).resolves.toBeUndefined();
    logged.mockRestore();

    expect(mocks.recordDeadLetterJob).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId,
        queueName: 'maintenance',
        jobName: 'asset-storage-cleanup',
        payload: cleanup,
        error: expect.objectContaining({ message: 'redis unreachable' })
      })
    );
  });

  it('never throws, even when the dead letter cannot be written', async () => {
    mocks.enqueueAssetStorageCleanup.mockRejectedValue(new Error('redis unreachable'));
    mocks.recordDeadLetterJob.mockRejectedValue(new Error('database down'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(queueAssetStorageCleanup(cleanup)).resolves.toBeUndefined();
    logged.mockRestore();
  });
});

describe('enqueueLessonVideoPipeline', () => {
  const pipeline = {
    mediaJobId: 'c1d2e3f4-0000-4000-8000-000000000001',
    assetId,
    storageKey,
    actorContext: { userId: triggeredByProfileId, organizationId }
  };

  const collectJobIds = (node: { opts: { jobId?: string }; children?: unknown[] }): string[] => [
    node.opts.jobId ?? '',
    ...(node.children ?? []).flatMap((child) => collectJobIds(child as typeof node))
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.flowAdd.mockResolvedValue({ job: { id: 'root', name: 'root' } });
  });

  it.each([true, false])(
    'names every job after the media job, so enqueueing it again adds nothing (transcription %s)',
    async (withTranscription) => {
      await enqueueLessonVideoPipeline({ ...pipeline, withTranscription });
      await enqueueLessonVideoPipeline({ ...pipeline, withTranscription });

      const [first, second] = mocks.flowAdd.mock.calls.map(([tree]) => collectJobIds(tree));
      expect(first).toEqual(second);
      expect(first.every((jobId) => jobId.startsWith(`pipeline-${pipeline.mediaJobId}-`))).toBe(true);
      expect(new Set(first).size).toBe(withTranscription ? 4 : 2);
      expect(first.some((jobId) => jobId.includes(':'))).toBe(false);
    }
  );

  it('gives another media job its own ids', async () => {
    await enqueueLessonVideoPipeline(pipeline);
    await enqueueLessonVideoPipeline({ ...pipeline, mediaJobId: 'c1d2e3f4-0000-4000-8000-000000000002' });

    const [first, second] = mocks.flowAdd.mock.calls.map(([tree]) => collectJobIds(tree));
    expect(first.filter((jobId) => second.includes(jobId))).toEqual([]);
  });
});
