import type { TCohortScheduleItem } from '@cio/utils/validation/cohort';

import type { CohortScheduleItem, CohortScheduleValues } from './types';

export type ScheduleItemType = CohortScheduleItem['itemType'];

/** A schedule field a cohort can follow from the course, set to its own value, or clear. */
export type ScheduleValueField = 'lessonAt' | 'callUrl' | 'recordingUrl' | 'dueBy';
export type ScheduleFieldMode = 'inherit' | 'set' | 'cleared';
export type ScheduleAccessMode = 'inherit' | 'open' | 'locked' | 'opens_on';

export type ScheduleFieldDraft = { mode: ScheduleFieldMode; value: string };

export type CohortScheduleDraft = {
  fields: Record<ScheduleValueField, ScheduleFieldDraft>;
  access: { mode: ScheduleAccessMode; unlockAt: string };
};

const DATE_FIELDS: ScheduleValueField[] = ['lessonAt', 'dueBy'];

/** The value fields a cohort can change on an item, in display order. */
export function scheduleFieldsFor(itemType: ScheduleItemType, isLiveSession: boolean): ScheduleValueField[] {
  if (itemType === 'exercise') return ['dueBy'];

  return isLiveSession ? ['lessonAt', 'callUrl', 'recordingUrl'] : [];
}

export function isDateField(field: ScheduleValueField): boolean {
  return DATE_FIELDS.includes(field);
}

/** An ISO instant as a `datetime-local` input value in the viewer's time zone. */
export function toDateTimeInput(value: string | null | undefined): string {
  if (!value) return '';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);

  return local.toISOString().slice(0, 16);
}

function fromDateTimeInput(value: string): string | null {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatScheduleDate(value: string | null | undefined): string {
  if (!value) return '';

  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** True when the cohort follows the course for every field of the item. */
export function followsCourse(item: CohortScheduleItem): boolean {
  return Object.keys(item.values).length === 0 && item.clearedFields.length === 0;
}

function fieldDraft(item: CohortScheduleItem, field: ScheduleValueField): ScheduleFieldDraft {
  const cleared = (item.clearedFields as string[]).includes(field);
  if (cleared) return { mode: 'cleared', value: '' };

  const value = (item.values as Partial<CohortScheduleValues>)[field];
  if (value === undefined || value === null) return { mode: 'inherit', value: '' };

  return { mode: 'set', value: isDateField(field) ? toDateTimeInput(String(value)) : String(value) };
}

export function draftFromItem(item: CohortScheduleItem): CohortScheduleDraft {
  const values = item.values as Partial<CohortScheduleValues>;
  const unlockAt = values.unlockAt ?? null;
  const accessMode: ScheduleAccessMode = unlockAt
    ? 'opens_on'
    : values.isUnlocked === true
      ? 'open'
      : values.isUnlocked === false
        ? 'locked'
        : 'inherit';

  return {
    fields: {
      lessonAt: fieldDraft(item, 'lessonAt'),
      callUrl: fieldDraft(item, 'callUrl'),
      recordingUrl: fieldDraft(item, 'recordingUrl'),
      dueBy: fieldDraft(item, 'dueBy')
    },
    access: { mode: accessMode, unlockAt: toDateTimeInput(unlockAt) }
  };
}

/** The save payload for a draft. A field left on "Same as course" is omitted, so it follows the course. */
export function itemFromDraft(
  item: Pick<CohortScheduleItem, 'itemType' | 'itemId'>,
  draft: CohortScheduleDraft,
  fields: ScheduleValueField[]
): TCohortScheduleItem {
  const values: Record<string, string | boolean> = {};
  const clearedFields: string[] = [];

  for (const field of fields) {
    const { mode, value } = draft.fields[field];
    if (mode === 'cleared') {
      clearedFields.push(field);
      continue;
    }
    if (mode !== 'set') continue;

    const stored = isDateField(field) ? fromDateTimeInput(value) : value.trim();
    if (stored) values[field] = stored;
  }

  if (draft.access.mode === 'open') values.isUnlocked = true;
  if (draft.access.mode === 'locked') values.isUnlocked = false;
  if (draft.access.mode === 'opens_on') {
    const unlockAt = fromDateTimeInput(draft.access.unlockAt);
    if (unlockAt) values.unlockAt = unlockAt;
  }

  return { itemType: item.itemType, itemId: item.itemId, values, clearedFields } as TCohortScheduleItem;
}

/** A follow-the-course payload: no values and nothing cleared removes the cohort's override. */
export function inheritItem(item: Pick<CohortScheduleItem, 'itemType' | 'itemId'>): TCohortScheduleItem {
  return { itemType: item.itemType, itemId: item.itemId, values: {}, clearedFields: [] } as TCohortScheduleItem;
}
