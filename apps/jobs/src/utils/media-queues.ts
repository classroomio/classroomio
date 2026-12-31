import { JOB_NAMES, QUEUE_NAMES, type QueueName } from '@cio/jobs';

/** The queue each `media_job` step runs on, keyed by the BullMQ job name `media_job.job_ids` is keyed by. */
export const MEDIA_QUEUE_NAME_BY_JOB_NAME = new Map<string, QueueName>([
  [JOB_NAMES.media.probeMetadata, QUEUE_NAMES.media],
  [JOB_NAMES.media.generateThumbnail, QUEUE_NAMES.media],
  [JOB_NAMES.media.extractAudio, QUEUE_NAMES.media],
  [JOB_NAMES.media.compressVideo, QUEUE_NAMES.media],
  [JOB_NAMES.mediaTranscribe.transcribeAudio, QUEUE_NAMES.mediaTranscribe]
]);

/** Maps each media step's job name to its queue, opening each distinct queue once with `openQueue`. */
export function buildMediaQueueByJobName<Queue>(openQueue: (name: QueueName) => Queue): Map<string, Queue> {
  const queueNames = new Set(MEDIA_QUEUE_NAME_BY_JOB_NAME.values());
  const queues = new Map([...queueNames].map((queueName) => [queueName, openQueue(queueName)]));

  return new Map(
    [...MEDIA_QUEUE_NAME_BY_JOB_NAME].map(([jobName, queueName]) => [jobName, queues.get(queueName) as Queue])
  );
}
