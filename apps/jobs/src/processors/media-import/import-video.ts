import { DelayedError, UnrecoverableError, type Job } from 'bullmq';

import { recordDeadLetterJob } from '@cio/db/queries';
import {
  decideVideoImportDownloadWait,
  QUEUE_NAMES,
  VIDEO_IMPORT_DOWNLOAD_WAIT_MS,
  ZVideoImportPayload,
  type TVideoImportPayload
} from '@cio/jobs';
import {
  discardFailedVideoImport,
  readVideoImportHost,
  runVideoImport,
  VideoImportError
} from '@cio/core/services/assets/video-import';

import { errorMessage } from '../../utils/cancel';
import { log } from '../../utils/logger';

/**
 * Runs one import. Failures that another attempt cannot fix (a blocked link, a web page instead of a
 * video, a file over the limit) become `UnrecoverableError`, so BullMQ stops retrying them.
 */
export async function processVideoImport(
  payload: TVideoImportPayload
): Promise<{ status: 'imported' | 'skipped' | 'waiting' }> {
  try {
    return await runVideoImport(payload);
  } catch (error) {
    if (error instanceof VideoImportError && !error.retryable) {
      throw new UnrecoverableError(`${error.code}: ${error.message}`);
    }

    throw error;
  }
}

type TVideoImportJob = Pick<Job, 'data' | 'updateData' | 'moveToDelayed'>;

/**
 * Runs a queued import job. While the organization is downloading another import, puts the job back for
 * `VIDEO_IMPORT_DOWNLOAD_WAIT_MS`, which frees the worker slot for another organization's import, until the wait
 * budget runs out; then it fails like any other error.
 * @throws DelayedError when the job was put back to wait for its organization's turn
 */
export async function processVideoImportJob(
  job: TVideoImportJob,
  token: string | undefined
): Promise<{ status: 'imported' | 'skipped' }> {
  const payload = ZVideoImportPayload.parse(job.data);
  const result = await processVideoImport(payload);
  if (result.status !== 'waiting') {
    log.info('media-import-done', { assetId: payload.assetId, status: result.status });

    return { status: result.status };
  }

  const downloadWaits = payload.downloadWaits ?? 0;
  const decision = decideVideoImportDownloadWait(downloadWaits);
  if (!decision.shouldWait) {
    throw new Error(`The organization was still downloading another import after ${downloadWaits} waits`);
  }

  log.info('media-import-waiting-for-turn', {
    assetId: payload.assetId,
    organizationId: payload.organizationId,
    downloadWaits: decision.nextDownloadWaits
  });
  await job.updateData({ ...payload, downloadWaits: decision.nextDownloadWaits });
  await job.moveToDelayed(Date.now() + VIDEO_IMPORT_DOWNLOAD_WAIT_MS, token);

  throw new DelayedError();
}

type TFailedImportJob = {
  name: string;
  id?: string | null;
  data: unknown;
  attemptsMade: number;
  opts: { attempts?: number };
};

/** True on the last attempt, or when the failure was marked unrecoverable. */
export function isFinalImportFailure(job: TFailedImportJob, error: Error): boolean {
  if (error instanceof UnrecoverableError || error.name === 'UnrecoverableError') return true;

  return job.attemptsMade >= (job.opts.attempts ?? 1);
}

/**
 * Cleans up after an import that will not be retried: removes the placeholder and any partial file so
 * nothing broken stays in the media library, and records a dead letter. The source link is never
 * logged or stored here, only its host.
 */
export async function handleFailedVideoImport(job: TFailedImportJob, error: Error): Promise<void> {
  const payload = job.data as Partial<TVideoImportPayload>;
  const sourceHost = payload.sourceUrl ? readVideoImportHost(payload.sourceUrl) : 'unknown';

  log.error('media-import-failed', {
    assetId: payload.assetId,
    sourceHost,
    attempt: job.attemptsMade,
    error: errorMessage(error)
  });

  if (!isFinalImportFailure(job, error)) return;

  if (payload.assetId && payload.organizationId) {
    await discardFailedVideoImport(payload.assetId, payload.organizationId, payload.attemptId).catch((discardError) => {
      log.error('media-import-discard-failed', { assetId: payload.assetId, error: errorMessage(discardError) });
    });
  }

  await recordDeadLetterJob({
    organizationId: payload.organizationId ?? null,
    domain: 'media',
    runId: null,
    queueName: QUEUE_NAMES.mediaImport,
    jobName: job.name,
    bullmqJobId: job.id ?? null,
    payload: { assetId: payload.assetId ?? null, organizationId: payload.organizationId ?? null, sourceHost },
    error: { code: 'VIDEO_IMPORT_FAILED', message: errorMessage(error), stack: error.stack },
    attempts: job.attemptsMade
  });
}
