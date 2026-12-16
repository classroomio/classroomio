import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  clearDeadLetterReplayed,
  getDeadLetterJobById,
  listDeadLetterJobs,
  markDeadLetterReplayed
} from '@cio/db/queries';
import { getAssetById } from '@cio/db/queries/assets';
import type { TDeadLetterJob } from '@cio/db/types';
import {
  JOB_NAMES,
  QUEUE_NAMES,
  ZAdmitMediaJobPayload,
  ZHlsEncodePayload,
  enqueueAdmitMediaJob,
  enqueueHlsEncode,
  getQueue
} from '@cio/jobs';

type Replayer = (row: TDeadLetterJob) => Promise<string>;

async function replayAdmitMediaJob(row: TDeadLetterJob): Promise<string> {
  const payload = ZAdmitMediaJobPayload.parse(row.payload ?? {});

  return enqueueAdmitMediaJob(payload);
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

const REPLAYERS: Record<string, Replayer> = {
  [`${QUEUE_NAMES.maintenance}:${JOB_NAMES.maintenance.admitMediaJob}`]: replayAdmitMediaJob,
  'org-media-job-cap:enqueue-media-post-processing': replayAdmitMediaJob,
  [`${QUEUE_NAMES.mediaHls}:${JOB_NAMES.mediaHls.hlsEncode}`]: replayHlsEncode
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
 * records the replay. Throws 404 for a missing row, 409 when it was already
 * replayed, and 422 for a queue/job pair with no registered replayer. The claim
 * is released again if the re-enqueue fails, so the row stays replayable.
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

  const claimed = await markDeadLetterReplayed(deadLetterId);
  if (!claimed) {
    throw new AppError('Dead-letter job was already replayed', ErrorCodes.CONFLICT, 409);
  }

  try {
    const jobId = await replayer(row);

    return { jobId };
  } catch (error) {
    await clearDeadLetterReplayed(deadLetterId).catch((releaseError) => {
      console.error('replayDeadLetterJobService claim release failed:', releaseError);
    });

    throw error;
  }
}
