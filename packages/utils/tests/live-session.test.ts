import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SESSION_DURATION_MINUTES,
  getLiveSessionEndsAt,
  getLiveSessionPhase,
  getLiveSessionStartsAt,
  getReleasedRecordingUrl,
  getSessionDurationMinutes
} from '../src/functions/live-session';

const start = '2026-10-09T10:00:00.000Z';
const startMs = new Date(start).getTime();
const minutes = (count: number) => count * 60_000;

describe('getLiveSessionPhase', () => {
  const session = { callUrl: 'https://zoom.us/j/1', lessonAt: start, sessionDurationMinutes: 30 };

  it('returns null without a call link or start time', () => {
    expect(getLiveSessionPhase({ ...session, callUrl: null }, startMs)).toBeNull();
    expect(getLiveSessionPhase({ ...session, lessonAt: null }, startMs)).toBeNull();
  });

  it('is upcoming before the start time', () => {
    expect(getLiveSessionPhase(session, startMs - 1)).toBe('upcoming');
  });

  it('is live from the start until the persisted duration elapses', () => {
    expect(getLiveSessionPhase(session, startMs)).toBe('live');
    expect(getLiveSessionPhase(session, startMs + minutes(30) - 1)).toBe('live');
  });

  it('is ended once the persisted duration elapses', () => {
    expect(getLiveSessionPhase(session, startMs + minutes(30))).toBe('ended');
  });

  it('falls back to 60 minutes when no duration is stored', () => {
    const legacy = { ...session, sessionDurationMinutes: null };

    expect(getLiveSessionPhase(legacy, startMs + minutes(59))).toBe('live');
    expect(getLiveSessionPhase(legacy, startMs + minutes(60))).toBe('ended');
  });
});

describe('getReleasedRecordingUrl', () => {
  const session = {
    callUrl: 'https://zoom.us/j/1',
    lessonAt: start,
    sessionDurationMinutes: 30,
    recordingUrl: 'https://zoom.us/rec/share/abc'
  };

  it('hides the recording until the session ends', () => {
    expect(getReleasedRecordingUrl(session, startMs - 1)).toBeNull();
    expect(getReleasedRecordingUrl(session, startMs + minutes(10))).toBeNull();
  });

  it('releases the recording once the session ends', () => {
    expect(getReleasedRecordingUrl(session, startMs + minutes(31))).toBe(session.recordingUrl);
  });
});

describe('getSessionDurationMinutes', () => {
  it('keeps a set length and falls back to the default', () => {
    expect(getSessionDurationMinutes(45)).toBe(45);
    expect(getSessionDurationMinutes(null)).toBe(DEFAULT_SESSION_DURATION_MINUTES);
    expect(getSessionDurationMinutes(undefined)).toBe(DEFAULT_SESSION_DURATION_MINUTES);
  });
});

describe('getLiveSessionStartsAt', () => {
  it('turns a Postgres timestamp into an ISO time in UTC', () => {
    expect(getLiveSessionStartsAt('2026-10-09 03:00:00.123456-07')).toBe('2026-10-09T10:00:00.123Z');
    expect(getLiveSessionStartsAt('2026-10-09 10:00:00+00')).toBe(start);
    expect(getLiveSessionStartsAt(start)).toBe(start);
  });

  it('returns null without a valid start', () => {
    expect(getLiveSessionStartsAt(null)).toBeNull();
    expect(getLiveSessionStartsAt('not a date')).toBeNull();
  });
});

describe('getLiveSessionEndsAt', () => {
  it('adds the length to the start', () => {
    expect(getLiveSessionEndsAt(start, 90)).toBe('2026-10-09T11:30:00.000Z');
    expect(getLiveSessionEndsAt('2026-10-09T10:00:00+02:00', null)).toBe(
      new Date(Date.parse('2026-10-09T08:00:00.000Z') + minutes(DEFAULT_SESSION_DURATION_MINUTES)).toISOString()
    );
  });

  it('returns null without a valid start', () => {
    expect(getLiveSessionEndsAt(null, 30)).toBeNull();
    expect(getLiveSessionEndsAt('not a date', 30)).toBeNull();
  });
});
