import { setTimeout as delay } from 'node:timers/promises';

/**
 * Runs `work`, and again after each of `delaysMs` while it rejects; rejects with the last error once every attempt
 * failed. Only for work that is safe to repeat.
 */
export async function retrying<Result>(work: () => Promise<Result>, delaysMs: readonly number[]): Promise<Result> {
  for (const waitMs of delaysMs) {
    try {
      return await work();
    } catch {
      await delay(waitMs);
    }
  }

  return work();
}
