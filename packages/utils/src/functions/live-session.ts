export const DEFAULT_SESSION_DURATION_MINUTES = 60;
export const MIN_SESSION_DURATION_MINUTES = 15;
export const MAX_SESSION_DURATION_MINUTES = 480;

export type LiveSessionPhase = 'upcoming' | 'live' | 'ended';

export type LiveSessionTiming = {
  callUrl: string | null | undefined;
  lessonAt: string | null | undefined;
  sessionDurationMinutes?: number | null;
};

/** A session's length in minutes, or the default length when none is set. */
export function getSessionDurationMinutes(sessionDurationMinutes: number | null | undefined): number {
  return sessionDurationMinutes ?? DEFAULT_SESSION_DURATION_MINUTES;
}

function readSessionStartMs(lessonAt: string | null | undefined): number | null {
  if (!lessonAt) return null;

  const startMs = new Date(lessonAt).getTime();

  return Number.isNaN(startMs) ? null : startMs;
}

/** `lessonAt` as an ISO timestamp in UTC, or null when it is not a valid start. */
export function getLiveSessionStartsAt(lessonAt: string | null | undefined): string | null {
  const startMs = readSessionStartMs(lessonAt);
  if (startMs === null) return null;

  return new Date(startMs).toISOString();
}

/** When a session starting at `lessonAt` ends, as an ISO timestamp, or null when it has no valid start. */
export function getLiveSessionEndsAt(
  lessonAt: string | null | undefined,
  sessionDurationMinutes: number | null | undefined
): string | null {
  const startMs = readSessionStartMs(lessonAt);
  if (startMs === null) return null;

  return new Date(startMs + getSessionDurationMinutes(sessionDurationMinutes) * 60_000).toISOString();
}

/**
 * Where a scheduled live session sits relative to `now`, or null when the lesson has no call link or start time.
 */
export function getLiveSessionPhase(session: LiveSessionTiming, now: number = Date.now()): LiveSessionPhase | null {
  if (!session.callUrl || !session.lessonAt) return null;

  const startMs = new Date(session.lessonAt).getTime();
  if (Number.isNaN(startMs)) return null;

  const endMs = startMs + getSessionDurationMinutes(session.sessionDurationMinutes) * 60_000;

  if (now < startMs) return 'upcoming';
  if (now < endMs) return 'live';

  return 'ended';
}

/**
 * The recording link students may see: only once the session has ended.
 */
export function getReleasedRecordingUrl(
  session: LiveSessionTiming & { recordingUrl: string | null | undefined },
  now: number = Date.now()
): string | null {
  if (!session.recordingUrl) return null;

  return getLiveSessionPhase(session, now) === 'ended' ? session.recordingUrl : null;
}
