import type { JobsOptions, QueueOptions } from 'bullmq';

import { QUEUE_NAMES, type QueueName } from './names';

/**
 * Per-queue defaults. Tuned roughly for the workload:
 *
 * - Heavy/external work (media, webhooks): more attempts, longer backoff,
 *   longer retention so we can replay.
 * - Paid external work (transcription, HLS encodes): one retry only.
 * - Light/internal work (emails, notifications, outbox): faster retry,
 *   short retention.
 */
export const QUEUE_DEFAULTS: Record<QueueName, JobsOptions> = {
  [QUEUE_NAMES.media]: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: { age: 86_400, count: 1_000 },
    removeOnFail: { age: 7 * 86_400 }
  },
  [QUEUE_NAMES.mediaTranscribe]: {
    // A retry resumes the stored AssemblyAI transcript rather than billing the audio again, so one retry is enough.
    attempts: 2,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: { age: 86_400, count: 500 },
    removeOnFail: { age: 14 * 86_400 }
  },
  [QUEUE_NAMES.mediaHls]: {
    // One retry only: an encode is expensive, and a second failure is almost
    // always the source rather than the machine.
    attempts: 2,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: { age: 86_400, count: 500 },
    removeOnFail: { age: 7 * 86_400 }
  },
  [QUEUE_NAMES.mediaImport]: {
    // The payload holds a link that opens the video without signing in, so a finished job is never kept.
    attempts: 3,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: true,
    removeOnFail: true
  },
  [QUEUE_NAMES.storageCleanup]: {
    attempts: 8,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: { age: 86_400, count: 1_000 },
    removeOnFail: { age: 14 * 86_400 }
  },
  [QUEUE_NAMES.youtubeCaptions]: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: { age: 86_400, count: 1_000 },
    removeOnFail: { age: 7 * 86_400 }
  },
  [QUEUE_NAMES.emails]: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: { age: 6 * 3_600, count: 5_000 },
    removeOnFail: { age: 7 * 86_400 }
  },
  [QUEUE_NAMES.notifications]: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: { age: 6 * 3_600, count: 5_000 },
    removeOnFail: { age: 7 * 86_400 }
  },
  [QUEUE_NAMES.webhooks]: {
    attempts: 8,
    backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: { age: 86_400, count: 5_000 },
    removeOnFail: { age: 14 * 86_400 }
  },
  [QUEUE_NAMES.courseImports]: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: { age: 7 * 86_400, count: 500 },
    removeOnFail: { age: 14 * 86_400 }
  },
  [QUEUE_NAMES.agentCourseGeneration]: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: { age: 7 * 86_400, count: 1_000 },
    removeOnFail: { age: 14 * 86_400 }
  },
  [QUEUE_NAMES.onboardingBootstrap]: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: { age: 7 * 86_400, count: 500 },
    removeOnFail: { age: 14 * 86_400 }
  },
  [QUEUE_NAMES.audience]: {
    // One attempt: the writes are idempotent per member, but a blind retry of a
    // partially-applied chunk would double the audit rows.
    attempts: 1,
    removeOnComplete: { age: 24 * 3_600, count: 500 },
    removeOnFail: { age: 7 * 86_400 }
  },
  [QUEUE_NAMES.activityPackage]: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: { age: 86_400, count: 1_000 },
    removeOnFail: { age: 7 * 86_400 }
  },
  [QUEUE_NAMES.maintenance]: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: { age: 86_400, count: 100 },
    removeOnFail: { age: 7 * 86_400 }
  },
  [QUEUE_NAMES.kbSources]: {
    attempts: 1,
    removeOnComplete: { age: 86_400, count: 500 },
    removeOnFail: { age: 7 * 86_400 }
  }
};

export function buildQueueOptions(name: QueueName, override?: Partial<QueueOptions>): QueueOptions {
  return {
    ...override,
    defaultJobOptions: {
      ...QUEUE_DEFAULTS[name],
      ...(override?.defaultJobOptions ?? {})
    }
  } as QueueOptions;
}
