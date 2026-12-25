import { describe, expect, it } from 'vitest';

import { AUDIENCE_JOB_MAX_AGE_MS, isAudienceJobExpired } from './audience-job-age';

const QUEUED_AT = Date.UTC(2026, 11, 1);

describe('isAudienceJobExpired', () => {
  it.each([
    ['just queued', 0, false],
    ['exactly 24 hours old', AUDIENCE_JOB_MAX_AGE_MS, false],
    ['older than 24 hours', AUDIENCE_JOB_MAX_AGE_MS + 1, true]
  ])('%s', (_label, ageMs, expected) => {
    expect(isAudienceJobExpired(QUEUED_AT, QUEUED_AT + ageMs)).toBe(expected);
  });
});
