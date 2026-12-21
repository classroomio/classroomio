import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  purgeAssetStorage: vi.fn(),
  recordDeadLetterJob: vi.fn(),
  logError: vi.fn()
}));

vi.mock('@cio/core/services/assets/assets', () => ({ purgeAssetStorage: mocks.purgeAssetStorage }));
vi.mock('@cio/db/queries', () => ({ recordDeadLetterJob: mocks.recordDeadLetterJob }));
vi.mock('../../utils/cancel', () => ({
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : String(error))
}));
vi.mock('../../utils/logger', () => ({ log: { info: () => {}, warn: () => {}, error: mocks.logError } }));

import { handleFailedAssetStorageCleanup, processAssetStorageCleanup } from './asset-storage-cleanup';

const PAYLOAD = {
  assetId: 'asset-1',
  organizationId: 'org-1',
  prefixes: [{ bucket: 'videos', prefix: 'asset-1/' }],
  keys: [{ bucket: 'videos', key: 'asset-1/import-run-1.mp4' }],
  unfinishedVideoUploadPrefixes: ['asset-1/import-run-1']
};

function failedJob(attemptsMade: number) {
  return { name: 'asset-storage-cleanup', id: '42', data: PAYLOAD, attemptsMade, opts: { attempts: 8 } };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.purgeAssetStorage.mockResolvedValue(undefined);
  mocks.recordDeadLetterJob.mockResolvedValue(undefined);
});

describe('processAssetStorageCleanup', () => {
  it('purges what the payload names', async () => {
    await expect(processAssetStorageCleanup(PAYLOAD)).resolves.toEqual({ assetId: 'asset-1' });

    expect(mocks.purgeAssetStorage).toHaveBeenCalledWith(PAYLOAD);
  });

  it('lets a storage failure through so BullMQ retries the job', async () => {
    mocks.purgeAssetStorage.mockRejectedValue(new Error('storage did not answer'));

    await expect(processAssetStorageCleanup(PAYLOAD)).rejects.toThrow('storage did not answer');
  });

  it('rejects a payload that is not a cleanup', async () => {
    await expect(processAssetStorageCleanup({ assetId: 'asset-1' })).rejects.toThrow();
    expect(mocks.purgeAssetStorage).not.toHaveBeenCalled();
  });
});

describe('handleFailedAssetStorageCleanup', () => {
  it('only logs a failure that will be retried', async () => {
    await handleFailedAssetStorageCleanup(failedJob(3), new Error('storage did not answer'));

    expect(mocks.logError).toHaveBeenCalled();
    expect(mocks.recordDeadLetterJob).not.toHaveBeenCalled();
  });

  it('keeps the whole payload as a dead letter on the storage-cleanup queue after the last attempt', async () => {
    await handleFailedAssetStorageCleanup(failedJob(8), new Error('storage did not answer'));

    expect(mocks.recordDeadLetterJob).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        queueName: 'storage-cleanup',
        jobName: 'asset-storage-cleanup',
        bullmqJobId: '42',
        payload: PAYLOAD,
        attempts: 8,
        error: expect.objectContaining({ code: 'WORKER_EXHAUSTED_RETRIES', message: 'storage did not answer' })
      })
    );
  });
});
