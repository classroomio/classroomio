/**
 * How long one call to the job queue may take before the caller stops waiting. The Redis client queues commands
 * through an outage instead of failing them, so without a deadline a stalled Redis holds the caller indefinitely.
 */
export const QUEUE_CALL_DEADLINE_MS = 5_000;

/**
 * Rejects when `operation` has not settled within `deadlineMs`. The operation itself keeps running: only the caller
 * stops waiting, so a caller that gives up must treat the outcome as unknown.
 */
export async function withQueueDeadline<TResult>(
  operation: Promise<TResult>,
  label: string,
  deadlineMs: number = QUEUE_CALL_DEADLINE_MS
): Promise<TResult> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${deadlineMs}ms`)), deadlineMs);
  });

  try {
    return await Promise.race([operation, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
