import type { LearningPathDetail, PathSettingsDraft, UpdateLearningPathInput } from '../../utils/types';

const DEFAULT_REMINDER_DAYS_BEFORE = [7, 1];
const DEFAULT_OVERDUE_REMINDER_EVERY_DAYS = 7;
const DEFAULT_OVERDUE_REMINDER_LIMIT = 4;
const MAX_REMINDER_DAYS = 10;
const MAX_REMINDER_DAY = 365;

export function toPathSettingsDraft(path: LearningPathDetail): PathSettingsDraft {
  return {
    name: path.name,
    description: path.description,
    coverImage: path.coverImage ?? '',
    coverImageAlt: path.coverImageAlt ?? '',
    welcomeEmailMessage: path.welcomeEmailMessage ?? '',
    slug: path.slug ?? '',
    selfEnrollment: path.selfEnrollment ?? true,
    sequentialUnlock: path.sequentialUnlock ?? true,
    isPublished: path.isPublished ?? false,
    isPrivate: path.isPrivate ?? false,
    isPaused: Boolean(path.pausedAt),
    showAuthors: path.showAuthors ?? false,
    showDuration: path.showDuration ?? true,
    durationMinutesOverride: path.durationMinutesOverride ?? null,
    reminderDaysBefore: [...(path.reminderDaysBefore ?? DEFAULT_REMINDER_DAYS_BEFORE)],
    overdueReminderEveryDays: path.overdueReminderEveryDays ?? DEFAULT_OVERDUE_REMINDER_EVERY_DAYS,
    overdueReminderLimit: path.overdueReminderLimit ?? DEFAULT_OVERDUE_REMINDER_LIMIT,
    tagIds: [...(path.tagIds ?? [])]
  };
}

export function haveSameTagIds(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;

  const rightIds = new Set(right);

  return left.every((tagId) => rightIds.has(tagId));
}

export function isPathSettingsDraftDirty(draft: PathSettingsDraft, snapshot: PathSettingsDraft): boolean {
  const { tagIds: draftTagIds, ...draftFields } = draft;
  const { tagIds: snapshotTagIds, ...snapshotFields } = snapshot;

  return JSON.stringify(draftFields) !== JSON.stringify(snapshotFields) || !haveSameTagIds(draftTagIds, snapshotTagIds);
}

/**
 * Builds the update payload from a draft. Tags are left out: they are saved through the tags endpoint.
 */
export function toPathSettingsPayload(draft: PathSettingsDraft): UpdateLearningPathInput {
  const trimmedName = draft.name.trim();
  const trimmedDescription = draft.description.trim();
  const trimmedCoverImage = draft.coverImage.trim();
  const coverImageAlt = draft.coverImageAlt.trim();
  const trimmedWelcomeMessage = draft.welcomeEmailMessage.trim();
  const trimmedSlug = draft.slug.trim();

  return {
    name: trimmedName,
    description: trimmedDescription,
    coverImage: trimmedCoverImage ? trimmedCoverImage : null,
    coverImageAlt: coverImageAlt || null,
    welcomeEmailMessage: trimmedWelcomeMessage ? draft.welcomeEmailMessage : null,
    slug: trimmedSlug ? trimmedSlug : undefined,
    selfEnrollment: draft.selfEnrollment,
    sequentialUnlock: draft.sequentialUnlock,
    isPublished: draft.isPublished,
    isPrivate: draft.isPrivate,
    isPaused: draft.isPaused,
    showAuthors: draft.showAuthors,
    showDuration: draft.showDuration,
    durationMinutesOverride: draft.durationMinutesOverride,
    reminderDaysBefore: draft.reminderDaysBefore,
    overdueReminderEveryDays: draft.overdueReminderEveryDays,
    overdueReminderLimit: draft.overdueReminderLimit
  };
}

export function formatReminderDays(days: number[]): string {
  return days.join(', ');
}

/**
 * Parses a comma or space separated list of whole days (1–365, at most 10) into unique days,
 * largest first. Returns `undefined` when any entry is not a valid day. Empty text means no reminders.
 */
export function parseReminderDays(text: string): number[] | undefined {
  const entries = text.split(/[\s,]+/).filter(Boolean);
  const days: number[] = [];

  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) return undefined;

    const day = Number(entry);
    if (day < 1 || day > MAX_REMINDER_DAY) return undefined;

    days.push(day);
  }

  const uniqueDays = [...new Set(days)].sort((left, right) => right - left);
  if (uniqueDays.length > MAX_REMINDER_DAYS) return undefined;

  return uniqueDays;
}

export function splitMinutes(totalMinutes: number): { hours: number; minutes: number } {
  const wholeMinutes = Math.max(0, Math.round(totalMinutes));

  return { hours: Math.floor(wholeMinutes / 60), minutes: wholeMinutes % 60 };
}
