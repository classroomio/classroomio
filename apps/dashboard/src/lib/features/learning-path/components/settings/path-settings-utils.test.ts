import { describe, expect, it } from 'vitest';
import {
  haveSameTagIds,
  isPathSettingsDraftDirty,
  parseReminderDays,
  splitMinutes,
  toPathSettingsDraft,
  toPathSettingsPayload
} from './path-settings-utils';
import type { LearningPathDetail } from '../../utils/types';

function createPath(overrides: Partial<LearningPathDetail> = {}): LearningPathDetail {
  return {
    id: 'path-1',
    publicId: 'P1234567',
    name: 'Onboarding',
    description: 'First week',
    coverImage: null,
    coverImageAlt: null,
    welcomeEmailMessage: null,
    slug: 'onboarding',
    selfEnrollment: true,
    sequentialUnlock: false,
    isPublished: true,
    isPrivate: false,
    pausedAt: null,
    showAuthors: false,
    showDuration: true,
    durationMinutesOverride: null,
    reminderDaysBefore: [7, 1],
    overdueReminderEveryDays: 7,
    overdueReminderLimit: 4,
    tagIds: ['tag-a'],
    ...overrides
  } as LearningPathDetail;
}

describe('parseReminderDays', () => {
  it('returns unique days largest first', () => {
    expect(parseReminderDays('1, 7 3,7')).toEqual([7, 3, 1]);
  });

  it('treats empty text as no reminders', () => {
    expect(parseReminderDays('  ')).toEqual([]);
  });

  it('rejects entries that are not whole days in range', () => {
    expect(parseReminderDays('7, x')).toBeUndefined();
    expect(parseReminderDays('0')).toBeUndefined();
    expect(parseReminderDays('366')).toBeUndefined();
    expect(parseReminderDays('1.5')).toBeUndefined();
  });

  it('rejects more than ten days', () => {
    expect(parseReminderDays('1,2,3,4,5,6,7,8,9,10,11')).toBeUndefined();
  });
});

describe('toPathSettingsDraft', () => {
  it('reads a paused path as paused', () => {
    expect(toPathSettingsDraft(createPath({ pausedAt: '2026-12-01T00:00:00.000Z' })).isPaused).toBe(true);
  });

  it('copies arrays so editing the draft leaves the path untouched', () => {
    const path = createPath();
    const draft = toPathSettingsDraft(path);

    draft.tagIds.push('tag-b');
    draft.reminderDaysBefore.push(3);

    expect(path.tagIds).toEqual(['tag-a']);
    expect(path.reminderDaysBefore).toEqual([7, 1]);
  });
});

describe('isPathSettingsDraftDirty', () => {
  it('ignores tag order', () => {
    const snapshot = toPathSettingsDraft(createPath({ tagIds: ['tag-a', 'tag-b'] }));
    const draft = { ...snapshot, tagIds: ['tag-b', 'tag-a'] };

    expect(isPathSettingsDraftDirty(draft, snapshot)).toBe(false);
  });

  it('notices a changed reminder setting', () => {
    const snapshot = toPathSettingsDraft(createPath());
    const draft = { ...snapshot, overdueReminderLimit: 0 };

    expect(isPathSettingsDraftDirty(draft, snapshot)).toBe(true);
  });
});

describe('haveSameTagIds', () => {
  it('compares sets of ids', () => {
    expect(haveSameTagIds(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(haveSameTagIds(['a'], ['a', 'b'])).toBe(false);
  });
});

describe('toPathSettingsPayload', () => {
  it('sends empty alt text as null and leaves tags out', () => {
    const draft = { ...toPathSettingsDraft(createPath()), coverImageAlt: '   ' };
    const payload = toPathSettingsPayload(draft);

    expect(payload.coverImageAlt).toBeNull();
    expect(payload).not.toHaveProperty('tagIds');
  });
});

describe('splitMinutes', () => {
  it('splits into hours and minutes', () => {
    expect(splitMinutes(135)).toEqual({ hours: 2, minutes: 15 });
    expect(splitMinutes(45)).toEqual({ hours: 0, minutes: 45 });
  });
});
