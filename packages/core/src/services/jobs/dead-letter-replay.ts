import { AppError, ErrorCodes } from '@cio/utils/errors';
import { getDeadLetterJobById, listDeadLetterJobs, markDeadLetterReplayed } from '@cio/db/queries';
import { getAssetById } from '@cio/db/queries/assets';
import type { TDeadLetterJob } from '@cio/db/types';
import {
  JOB_NAMES,
  QUEUE_NAMES,
  ZAdmitMediaJobPayload,
  ZAssetStorageCleanupPayload,
  ZHlsEncodePayload,
  enqueueAdmitMediaJob,
  enqueueAssetStorageCleanup,
  enqueueHlsEncode,
  getQueue
} from '@cio/jobs';

type Replayer = (row: TDeadLetterJob) => Promise<string>;

async function replayAdmitMediaJob(row: TDeadLetterJob): Promise<string> {
  const payload = ZAdmitMediaJobPayload.parse(row.payload ?? {});

  return enqueueAdmitMediaJob({ ...payload, withTranscription: payload.withTranscription ?? false });
}

async function replayHlsEncode(row: TDeadLetterJob): Promise<string> {
  const stored = (row.payload ?? {}) as Record<string, unknown>;
  const assetId = typeof stored.assetId === 'string' ? stored.assetId : null;
  const organizationId = row.organizationId;
  if (!assetId || !organizationId) {
    throw new AppError('Dead-letter row has no asset to encode', ErrorCodes.VALIDATION_ERROR, 422);
  }

  const parsed = ZHlsEncodePayload.safeParse(stored);
  let payload = parsed.success ? parsed.data : null;

  if (!payload) {
    const asset = await getAssetById(assetId, organizationId);
    if (!asset?.storageKey) {
      throw new AppError('Asset no longer has a source to encode', ErrorCodes.NOT_FOUND, 404);
    }

    payload = { assetId, storageKey: asset.storageKey, actorContext: { userId: null, organizationId } };
  }

  const existing = await getQueue(QUEUE_NAMES.mediaHls).getJob(`hls-encode-${assetId}`);
  if (existing) {
    const state = await existing.getState();
    if (state === 'failed' || state === 'completed') {
      await existing.remove();
    }
  }

  return enqueueHlsEncode(payload);
}

/**
 * Queues a saved storage cleanup again from its stored payload. Deleting is idempotent, so files already gone are
 * fine, and the job id is derived from the row so a repeated replay adds nothing while the first job is still held.
 */
async function replayAssetStorageCleanup(row: TDeadLetterJob): Promise<string> {
  const parsed = ZAssetStorageCleanupPayload.safeParse(row.payload ?? {});
  if (!parsed.success) {
    throw new AppError('Dead-letter row has no storage cleanup to replay', ErrorCodes.VALIDATION_ERROR, 422);
  }

  return enqueueAssetStorageCleanup(parsed.data, { jobId: `dead-letter-${row.id}` });
}

const REPLAYERS: Record<string, Replayer> = {
  [`${QUEUE_NAMES.maintenance}:${JOB_NAMES.maintenance.admitMediaJob}`]: replayAdmitMediaJob,
  'org-media-job-cap:enqueue-media-post-processing': replayAdmitMediaJob,
  [`${QUEUE_NAMES.mediaHls}:${JOB_NAMES.mediaHls.hlsEncode}`]: replayHlsEncode,
  [`${QUEUE_NAMES.storageCleanup}:${JOB_NAMES.storageCleanup.assetStorageCleanup}`]: replayAssetStorageCleanup,
  [`${QUEUE_NAMES.maintenance}:${JOB_NAMES.maintenance.assetStorageCleanup}`]: replayAssetStorageCleanup
};

function isReplayable(row: Pick<TDeadLetterJob, 'queueName' | 'jobName'>): boolean {
  return `${row.queueName}:${row.jobName}` in REPLAYERS;
}

/**
 * Lists dead-letter rows nobody has replayed yet, flagging which ones this
 * service knows how to re-enqueue.
 */
export async function listPendingDeadLetterJobs(options: { domain?: string; limit?: number } = {}) {
  const rows = await listDeadLetterJobs({ ...options, unreplayedOnly: true });

  return rows.map((row) => ({ ...row, replayable: isReplayable(row) }));
}

/**
 * Re-enqueues a dead-letter row's original job from its stored payload and
 * records the replay only after the queue accepted it. Throws 404 for a missing
 * row, 409 when it was already replayed, and 422 for a queue/job pair with no
 * registered replayer. Every replayer enqueues under a deterministic job id, so
 * a crash between enqueueing and recording leaves the row replayable and a
 * repeat replay cannot duplicate the job.
 */
export async function replayDeadLetterJobService(deadLetterId: string): Promise<{ jobId: string }> {
  const row = await getDeadLetterJobById(deadLetterId);
  if (!row) {
    throw new AppError('Dead-letter job not found', ErrorCodes.NOT_FOUND, 404);
  }

  const replayer = REPLAYERS[`${row.queueName}:${row.jobName}`];
  if (!replayer) {
    throw new AppError(
      `Jobs of ${row.queueName}/${row.jobName} cannot be replayed automatically`,
      ErrorCodes.VALIDATION_ERROR,
      422
    );
  }

  if (row.replayedAt) {
    throw new AppError('Dead-letter job was already replayed', ErrorCodes.CONFLICT, 409);
  }

  const jobId = await replayer(row);
  await markDeadLetterReplayed(deadLetterId);

  return { jobId };
}
