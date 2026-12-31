import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getFlowProducer, getQueue } from '../queues/factories';
import type { TActorContext, TVideoImportPayload } from '../payloads/media';

export interface EnqueueLessonVideoPipelineInput {
  mediaJobId: string;
  assetId: string;
  storageKey: string;
  actorContext: TActorContext;
  /** Adds the transcription steps. Off unless a caller has already checked the organization can be charged. */
  withTranscription?: boolean;
}

export interface EnqueueLessonVideoPipelineResult {
  /** BullMQ job id of the parent (transcribe-audio if enabled, otherwise generate-thumbnail). */
  rootJobId: string;
  /** All BullMQ job ids enqueued, keyed by job name. */
  jobIds: Record<string, string>;
}

function collectFlowJobIds(
  tree: Awaited<ReturnType<ReturnType<typeof getFlowProducer>['add']>>
): Record<string, string> {
  const jobIds: Record<string, string> = {};
  const visit = (node: typeof tree | undefined): void => {
    if (!node) return;

    jobIds[node.job.name] = node.job.id ?? '';
    node.children?.forEach(visit);
  };

  visit(tree);
  return jobIds;
}

function pipelineJobId(mediaJobId: string, jobName: string): string {
  return `pipeline-${mediaJobId}-${jobName}`;
}

/**
 * Enqueue the lesson-video post-processing pipeline.
 *
 * The flow looks like this:
 *
 *   transcribe-audio (media-transcribe)            <- parent
 *     └── extract-audio  (media)                   <- child
 *           └── generate-thumbnail (media)         <- grandchild (sequential)
 *                 └── probe-metadata (media)       <- runs first
 *
 * BullMQ runs children before parents, so probe runs first, then thumbnail,
 * then audio extract, then the transcription provider call. Each step is
 * retried independently. If transcription is disabled we drop the
 * transcribe + extract-audio nodes and use generate-thumbnail as the root.
 *
 * Each node payload is intentionally small — workers re-fetch the media_job
 * + asset rows from the DB to get the latest state.
 *
 * Every node's job id is derived from the media job, so enqueueing the same media job again (a retry resuming a
 * row whose flow ids were never recorded) adds nothing while BullMQ still holds the first flow's jobs.
 */
export async function enqueueLessonVideoPipeline(
  input: EnqueueLessonVideoPipelineInput
): Promise<EnqueueLessonVideoPipelineResult> {
  const { mediaJobId, assetId, storageKey, actorContext, withTranscription = false } = input;

  const sharedData = { mediaJobId, assetId, storageKey, actorContext };
  const flow = getFlowProducer();

  if (!withTranscription) {
    const tree = await flow.add({
      name: JOB_NAMES.media.generateThumbnail,
      queueName: QUEUE_NAMES.media,
      data: { ...sharedData, markJobCompleteOnSuccess: true },
      opts: {
        ...QUEUE_DEFAULTS[QUEUE_NAMES.media],
        jobId: pipelineJobId(mediaJobId, JOB_NAMES.media.generateThumbnail)
      },
      children: [
        {
          name: JOB_NAMES.media.probeMetadata,
          queueName: QUEUE_NAMES.media,
          data: sharedData,
          opts: {
            ...QUEUE_DEFAULTS[QUEUE_NAMES.media],
            jobId: pipelineJobId(mediaJobId, JOB_NAMES.media.probeMetadata),
            failParentOnFailure: true
          }
        }
      ]
    });

    return {
      rootJobId: tree.job.id ?? '',
      jobIds: collectFlowJobIds(tree)
    };
  }

  const tree = await flow.add({
    name: JOB_NAMES.mediaTranscribe.transcribeAudio,
    queueName: QUEUE_NAMES.mediaTranscribe,
    data: { mediaJobId, assetId, actorContext },
    opts: {
      ...QUEUE_DEFAULTS[QUEUE_NAMES.mediaTranscribe],
      jobId: pipelineJobId(mediaJobId, JOB_NAMES.mediaTranscribe.transcribeAudio)
    },
    children: [
      {
        name: JOB_NAMES.media.extractAudio,
        queueName: QUEUE_NAMES.media,
        data: sharedData,
        opts: { ...QUEUE_DEFAULTS[QUEUE_NAMES.media], jobId: pipelineJobId(mediaJobId, JOB_NAMES.media.extractAudio) },
        children: [
          {
            name: JOB_NAMES.media.generateThumbnail,
            queueName: QUEUE_NAMES.media,
            data: sharedData,
            opts: {
              ...QUEUE_DEFAULTS[QUEUE_NAMES.media],
              jobId: pipelineJobId(mediaJobId, JOB_NAMES.media.generateThumbnail)
            },
            children: [
              {
                name: JOB_NAMES.media.probeMetadata,
                queueName: QUEUE_NAMES.media,
                data: sharedData,
                opts: {
                  ...QUEUE_DEFAULTS[QUEUE_NAMES.media],
                  jobId: pipelineJobId(mediaJobId, JOB_NAMES.media.probeMetadata)
                }
              }
            ]
          }
        ]
      }
    ]
  });

  return {
    rootJobId: tree.job.id ?? '',
    jobIds: collectFlowJobIds(tree)
  };
}

/**
 * Enqueue only generate-thumbnail (new `media_job` row required). Used by the
 * "regenerate thumbnails" action from the media manager. Skips probe — the
 * asset already has a duration from the original pipeline.
 */
export async function enqueueGenerateThumbnailOnly(input: {
  mediaJobId: string;
  assetId: string;
  storageKey: string;
  actorContext: TActorContext;
}): Promise<EnqueueLessonVideoPipelineResult> {
  const { mediaJobId, assetId, storageKey, actorContext } = input;
  const sharedData = {
    mediaJobId,
    assetId,
    storageKey,
    actorContext,
    markJobCompleteOnSuccess: true
  };

  const job = await getQueue(QUEUE_NAMES.media).add(
    JOB_NAMES.media.generateThumbnail,
    sharedData,
    QUEUE_DEFAULTS[QUEUE_NAMES.media]
  );

  return {
    rootJobId: job.id ?? '',
    jobIds: {
      [JOB_NAMES.media.generateThumbnail]: job.id ?? ''
    }
  };
}

/**
 * Enqueue only extract-audio → transcribe-audio (new `media_job` row required).
 * Used for manual “generate transcript” when the initial pipeline had no AssemblyAI key.
 */
export async function enqueueTranscriptionOnly(input: {
  mediaJobId: string;
  assetId: string;
  storageKey: string;
  actorContext: TActorContext;
}): Promise<EnqueueLessonVideoPipelineResult> {
  const { mediaJobId, assetId, storageKey, actorContext } = input;
  const sharedData = { mediaJobId, assetId, storageKey, actorContext };
  const flow = getFlowProducer();

  const tree = await flow.add({
    name: JOB_NAMES.mediaTranscribe.transcribeAudio,
    queueName: QUEUE_NAMES.mediaTranscribe,
    data: { mediaJobId, assetId, actorContext },
    opts: QUEUE_DEFAULTS[QUEUE_NAMES.mediaTranscribe],
    children: [
      {
        name: JOB_NAMES.media.extractAudio,
        queueName: QUEUE_NAMES.media,
        data: sharedData,
        opts: QUEUE_DEFAULTS[QUEUE_NAMES.media]
      }
    ]
  });

  return {
    rootJobId: tree.job.id ?? '',
    jobIds: collectFlowJobIds(tree)
  };
}

/**
 * Queue a server-side HLS encode. The job id is derived from the asset so a
 * duplicate enqueue is dropped rather than encoding the same source twice.
 */
export async function enqueueHlsEncode(input: {
  assetId: string;
  storageKey: string;
  actorContext: TActorContext;
}): Promise<string> {
  const job = await getQueue(QUEUE_NAMES.mediaHls).add(JOB_NAMES.mediaHls.hlsEncode, input, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.mediaHls],
    jobId: `hls-encode-${input.assetId}`
  });

  return job.id ?? '';
}

/**
 * Per-organization cap on concurrent Fly HLS-encode machines — the one step
 * in the media pipeline that spins up a billed Fly machine per job, so it's
 * the only one with an org-wide cap (see classroomio/classroomio#1873).
 * Raised from 1 after a ~900-video SAVIA batch exhausted its one-at-a-time
 * queue slot; raise further per-plan once there's reason to.
 */
export const MAX_CONCURRENT_HLS_ENCODES_PER_ORG = 3;

/** Fixed poll interval while only waiting for the organization's HLS-encode slot to free up. */
export const HLS_ENCODE_CAPACITY_RETRY_DELAY_MS = 30_000;

/**
 * Upper bound on capacity-wait retries, tracked separately from the queue's
 * genuine-failure `attempts` budget so a deep queue of legitimate
 * same-organization encodes can't exhaust it just by waiting its turn. A
 * single stuck encoder can only hold the organization's slot open for the
 * 30-minute staleness window `countConvertingHlsEncodesForOrg` already
 * enforces, so this ceiling isn't what bounds a crashed machine — it's a
 * last-resort safety valve against a structural bug (e.g. a count query that
 * never clears). Sized for a deep per-organization backlog to drain at
 * MAX_CONCURRENT_HLS_ENCODES_PER_ORG at a time (3 days at the 30-second poll
 * interval) rather than for how long any single encode should legitimately
 * take.
 */
export const HLS_ENCODE_MAX_CAPACITY_RETRIES = 8_640;

/**
 * Decides, from "is the organization already at its HLS-encode cap", whether
 * to wait for the slot to free up instead of dispatching now. Pure so the
 * capacity-wait-budget logic can be tested without a BullMQ `Job`/`Worker`;
 * the caller performs the actual
 * `job.updateData`/`job.moveToDelayed`/`DelayedError` side effects.
 */
export function decideHlsEncodeCapacityRetry(
  atCapacity: boolean,
  capacityRetries: number
): { shouldRetry: boolean; nextCapacityRetries: number } {
  const shouldRetry = atCapacity && capacityRetries < HLS_ENCODE_MAX_CAPACITY_RETRIES;

  return { shouldRetry, nextCapacityRetries: capacityRetries + 1 };
}

/** How long an import waits before checking again whether its organization's other download has finished. */
export const VIDEO_IMPORT_DOWNLOAD_WAIT_MS = 30_000;

/**
 * How many times an import may wait for its organization's turn, kept apart from the queue's failure `attempts`. An
 * organization holds at most 5 pending imports and each download stops after 2 hours, so a turn comes well within
 * this budget (24 hours at the 30-second interval); it only bounds a count that never clears.
 */
export const VIDEO_IMPORT_MAX_DOWNLOAD_WAITS = 2_880;

/** Whether an import that found its organization busy should wait again, and the wait count to store if it does. */
export function decideVideoImportDownloadWait(downloadWaits: number): {
  shouldWait: boolean;
  nextDownloadWaits: number;
} {
  return { shouldWait: downloadWaits < VIDEO_IMPORT_MAX_DOWNLOAD_WAITS, nextDownloadWaits: downloadWaits + 1 };
}

function videoImportJobId(assetId: string): string {
  return `video-import-${assetId}`;
}

/** True while an import's job is queued, waiting for its next attempt or running, so it has not been lost. */
export async function isVideoImportJobLive(assetId: string): Promise<boolean> {
  const job = await getQueue(QUEUE_NAMES.mediaImport).getJob(videoImportJobId(assetId));
  if (!job) return false;

  const state = await job.getState();

  return state === 'waiting' || state === 'delayed' || state === 'prioritized' || state === 'active';
}

/**
 * Queue a video import from a link. The job id is derived from the asset so a duplicate enqueue is
 * dropped rather than downloading the same video twice.
 */
export async function enqueueVideoImport(input: TVideoImportPayload): Promise<string> {
  const job = await getQueue(QUEUE_NAMES.mediaImport).add(JOB_NAMES.mediaImport.importVideo, input, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.mediaImport],
    jobId: videoImportJobId(input.assetId)
  });

  return job.id ?? '';
}
