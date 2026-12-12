import { describe, expect, it } from 'vitest';

import { formatPostPath, fromDateTimeLocal, isFutureDateTimeLocal, toDateTimeLocal } from './post-utils';

describe('formatPostPath', () => {
  it('puts the post slug under the posts page', () => {
    expect(formatPostPath('blog', 'hello')).toBe('/blog/hello');
    expect(formatPostPath('news/updates', 'hello')).toBe('/news/updates/hello');
  });
});

describe('schedule input conversion', () => {
  it('round-trips an instant through the datetime-local value', () => {
    const instant = '2026-11-20T09:30:00.000Z';

    expect(fromDateTimeLocal(toDateTimeLocal(instant))).toBe(instant);
  });

  it('returns empty values for missing or invalid input', () => {
    expect(toDateTimeLocal(null)).toBe('');
    expect(toDateTimeLocal('not a date')).toBe('');
    expect(fromDateTimeLocal('')).toBeUndefined();
    expect(fromDateTimeLocal('nope')).toBeUndefined();
  });

  it('tells a future time from a past one', () => {
    const now = new Date('2026-11-20T10:00:00.000Z').getTime();

    expect(isFutureDateTimeLocal(toDateTimeLocal('2026-11-21T10:00:00.000Z'), now)).toBe(true);
    expect(isFutureDateTimeLocal(toDateTimeLocal('2026-11-19T10:00:00.000Z'), now)).toBe(false);
    expect(isFutureDateTimeLocal('', now)).toBe(false);
  });
});
