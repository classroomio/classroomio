import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  queueAdd: vi.fn(),
  enqueueAssetStorageCleanup: vi.fn(),
  recordDeadLetterJob: vi.fn(),
  deleteFromS3: vi.fn(),
  abortUnfinishedVideoUploads: vi.fn()
}));

vi.mock('@cio/jobs', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, enqueueAssetStorageCleanup: mocks.enqueueAssetStorageCleanup };
});

vi.mock('../../../../packages/jobs/src/queues/factories', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, getQueue: (name: string) => ({ add: (...args: unknown[]) => mocks.queueAdd(name, ...args) }) };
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

import { purgeAssetStorage, queueAssetStorageCleanup } from '@cio/core/services/assets/assets';
import { enqueueAssetStorageCleanup } from '@cio/jobs/enqueue';

const organizationId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const assetId = 'd7efc006-e133-4aee-9944-0bce676407bc';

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
        queueName: 'storage-cleanup',
        jobName: 'asset-storage-cleanup',
        payload: cleanup,
        error: expect.objectContaining({ message: 'redis unreachable' })
      })
    );
  });

  it('keeps the files as a dead letter when the queue does not answer within 5 seconds', async () => {
    mocks.enqueueAssetStorageCleanup.mockReturnValue(new Promise(() => undefined));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.useFakeTimers();

    try {
      const queued = queueAssetStorageCleanup(cleanup);
      await vi.advanceTimersByTimeAsync(5_000);
      await expect(queued).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
      logged.mockRestore();
    }

    expect(mocks.recordDeadLetterJob).toHaveBeenCalledWith(
      expect.objectContaining({
        queueName: 'storage-cleanup',
        payload: cleanup,
        error: expect.objectContaining({ message: 'asset-storage-cleanup enqueue timed out after 5000ms' })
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

describe('enqueueAssetStorageCleanup', () => {
  const cleanup = { organizationId, assetId, prefixes: [], keys: [{ bucket: 'videos', key: `${assetId}/source.mp4` }] };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.queueAdd.mockResolvedValue({ id: 'job-1' });
  });

  it('queues the cleanup on its own queue, not the maintenance queue, with eight attempts', async () => {
    await expect(enqueueAssetStorageCleanup(cleanup)).resolves.toBe('job-1');

    expect(mocks.queueAdd).toHaveBeenCalledWith(
      'storage-cleanup',
      'asset-storage-cleanup',
      cleanup,
      expect.objectContaining({ attempts: 8, backoff: { type: 'exponential', delay: 60_000 }, jobId: undefined })
    );
  });

  it('uses the job id it is given, so a repeated enqueue of the same cleanup adds nothing', async () => {
    await enqueueAssetStorageCleanup(cleanup, { jobId: 'dead-letter-row-1' });

    expect(mocks.queueAdd).toHaveBeenCalledWith(
      'storage-cleanup',
      'asset-storage-cleanup',
      cleanup,
      expect.objectContaining({ jobId: 'dead-letter-row-1' })
    );
  });
});
