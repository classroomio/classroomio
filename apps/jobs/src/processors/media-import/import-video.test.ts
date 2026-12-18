import { DelayedError, UnrecoverableError } from 'bullmq';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  class VideoImportError extends Error {
    constructor(
      message: string,
      readonly code: string,
      readonly retryable: boolean
    ) {
      super(message);
    }
  }

  return {
    VideoImportError,
    runVideoImport: vi.fn(),
    discardFailedVideoImport: vi.fn(),
    recordDeadLetterJob: vi.fn(),
    logError: vi.fn()
  };
});

vi.mock('@cio/core/services/assets/video-import', () => ({
  VideoImportError: mocks.VideoImportError,
  runVideoImport: mocks.runVideoImport,
  discardFailedVideoImport: mocks.discardFailedVideoImport,
  readVideoImportHost: (url: string) => new URL(url).hostname
}));
vi.mock('@cio/db/queries', () => ({ recordDeadLetterJob: mocks.recordDeadLetterJob }));
vi.mock('@cio/jobs', async (importOriginal) => importOriginal<typeof import('@cio/jobs')>());
vi.mock('../../utils/cancel', () => ({
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : String(error))
}));
vi.mock('../../utils/logger', () => ({ log: { info: () => {}, warn: () => {}, error: mocks.logError } }));

import { VIDEO_IMPORT_DOWNLOAD_WAIT_MS, VIDEO_IMPORT_MAX_DOWNLOAD_WAITS } from '@cio/jobs';

import {
  handleFailedVideoImport,
  isFinalImportFailure,
  processVideoImport,
  processVideoImportJob
} from './import-video';

const SOURCE_URL = 'https://zoom.us/rec/download/abc?access_token=secret-token';
const PAYLOAD = {
  assetId: 'asset-1',
  organizationId: 'org-1',
  actorId: 'profile-1',
  sourceUrl: SOURCE_URL,
  attemptId: 'attempt-1'
};

function failedJob(attemptsMade: number) {
  return { name: 'import-video', id: 'video-import-asset-1', data: PAYLOAD, attemptsMade, opts: { attempts: 3 } };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.discardFailedVideoImport.mockResolvedValue(true);
  mocks.recordDeadLetterJob.mockResolvedValue(undefined);
});

describe('processVideoImport', () => {
  it('returns the import result', async () => {
    mocks.runVideoImport.mockResolvedValue({ status: 'imported' });

    await expect(processVideoImport(PAYLOAD)).resolves.toEqual({ status: 'imported' });
    expect(mocks.runVideoImport).toHaveBeenCalledWith(PAYLOAD);
  });

  it('stops retrying a failure another attempt cannot fix', async () => {
    mocks.runVideoImport.mockRejectedValue(
      new mocks.VideoImportError('The link returned a web page', 'IMPORT_SOURCE_NOT_VIDEO', false)
    );

    await expect(processVideoImport(PAYLOAD)).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('lets BullMQ retry a failure that may pass', async () => {
    const busy = new mocks.VideoImportError('The link returned HTTP 503', 'IMPORT_SOURCE_UNAVAILABLE', true);
    mocks.runVideoImport.mockRejectedValue(busy);

    await expect(processVideoImport(PAYLOAD)).rejects.toBe(busy);
  });
});

describe('isFinalImportFailure', () => {
  it('is final on the last attempt or for an unrecoverable error', () => {
    expect(isFinalImportFailure(failedJob(1), new Error('busy'))).toBe(false);
    expect(isFinalImportFailure(failedJob(3), new Error('busy'))).toBe(true);
    expect(isFinalImportFailure(failedJob(1), new UnrecoverableError('not a video'))).toBe(true);
  });
});

describe('handleFailedVideoImport', () => {
  it('only logs a failure that will be retried', async () => {
    await handleFailedVideoImport(failedJob(1), new Error('busy'));

    expect(mocks.discardFailedVideoImport).not.toHaveBeenCalled();
    expect(mocks.recordDeadLetterJob).not.toHaveBeenCalled();
  });

  it('removes the asset and records a dead letter without the link on the final failure', async () => {
    await handleFailedVideoImport(failedJob(3), new Error('busy'));

    expect(mocks.discardFailedVideoImport).toHaveBeenCalledWith('asset-1', 'org-1', 'attempt-1');
    expect(mocks.recordDeadLetterJob).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        queueName: 'media-import',
        payload: { assetId: 'asset-1', organizationId: 'org-1', sourceHost: 'zoom.us' },
        attempts: 3
      })
    );
    expect(JSON.stringify(mocks.recordDeadLetterJob.mock.calls)).not.toContain('secret-token');
    expect(JSON.stringify(mocks.logError.mock.calls)).not.toContain('secret-token');
  });

  it('still records the dead letter when removing the asset fails', async () => {
    mocks.discardFailedVideoImport.mockRejectedValue(new Error('db down'));

    await handleFailedVideoImport(failedJob(1), new UnrecoverableError('not a video'));

    expect(mocks.recordDeadLetterJob).toHaveBeenCalled();
  });
});

describe('processVideoImportJob', () => {
  const PAYLOAD_IDS = {
    assetId: '11111111-1111-4111-8111-111111111111',
    organizationId: '22222222-2222-4222-8222-222222222222',
    actorId: '33333333-3333-4333-8333-333333333333'
  };

  function importJob(data: Record<string, unknown> = {}) {
    return {
      data: { ...PAYLOAD_IDS, sourceUrl: SOURCE_URL, ...data },
      updateData: vi.fn().mockResolvedValue(undefined),
      moveToDelayed: vi.fn().mockResolvedValue(undefined)
    };
  }

  it('returns the import result when the organization has a free turn', async () => {
    mocks.runVideoImport.mockResolvedValue({ status: 'imported' });
    const job = importJob();

    await expect(processVideoImportJob(job, 'token')).resolves.toEqual({ status: 'imported' });
    expect(job.moveToDelayed).not.toHaveBeenCalled();
  });

  it('puts the job back and frees the slot while the organization is downloading another import', async () => {
    mocks.runVideoImport.mockResolvedValue({ status: 'waiting' });
    const job = importJob({ downloadWaits: 4 });
    const before = Date.now();

    await expect(processVideoImportJob(job, 'token')).rejects.toBeInstanceOf(DelayedError);
    expect(job.updateData).toHaveBeenCalledWith(expect.objectContaining({ ...PAYLOAD_IDS, downloadWaits: 5 }));
    const [delayedUntil, token] = job.moveToDelayed.mock.calls[0];
    expect(delayedUntil).toBeGreaterThanOrEqual(before + VIDEO_IMPORT_DOWNLOAD_WAIT_MS);
    expect(token).toBe('token');
  });

  it('fails like any other error once the wait budget runs out', async () => {
    mocks.runVideoImport.mockResolvedValue({ status: 'waiting' });
    const job = importJob({ downloadWaits: VIDEO_IMPORT_MAX_DOWNLOAD_WAITS });

    await expect(processVideoImportJob(job, 'token')).rejects.toThrow(/still downloading another import/);
    expect(job.moveToDelayed).not.toHaveBeenCalled();
  });
});
