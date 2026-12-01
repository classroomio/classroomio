export const AUDIENCE_JOB_MAX_AGE_MS = 24 * 60 * 60 * 1_000;

export function isAudienceJobExpired(queuedAtMs: number, nowMs: number = Date.now()): boolean {
  return nowMs - queuedAtMs > AUDIENCE_JOB_MAX_AGE_MS;
}
