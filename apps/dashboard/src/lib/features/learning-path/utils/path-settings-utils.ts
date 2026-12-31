import type { LearningPathDetail, PathSettingsFields, UpdateLearningPathInput } from './types';

const SETTINGS_KEYS = [
  'name',
  'description',
  'coverImage',
  'welcomeEmailMessage',
  'slug',
  'selfEnrollment',
  'sequentialUnlock',
  'isPublished',
  'isPrivate'
] as const satisfies readonly (keyof PathSettingsFields)[];

type PathSettingsKey = (typeof SETTINGS_KEYS)[number];

export function toPathSettingsFields(path: Pick<LearningPathDetail, PathSettingsKey>): PathSettingsFields {
  return {
    name: path.name,
    description: path.description,
    coverImage: path.coverImage ?? '',
    welcomeEmailMessage: path.welcomeEmailMessage ?? '',
    slug: path.slug ?? '',
    selfEnrollment: path.selfEnrollment ?? true,
    sequentialUnlock: path.sequentialUnlock ?? true,
    isPublished: path.isPublished ?? false,
    isPrivate: path.isPrivate ?? false
  };
}

export function isPathSettingsDirty(fields: PathSettingsFields, saved: PathSettingsFields): boolean {
  return SETTINGS_KEYS.some((key) => fields[key] !== saved[key]);
}

/**
 * Builds the update payload from the fields that differ from the saved values only, so a save
 * never overwrites a value another surface changed after the form loaded.
 */
export function buildPathSettingsPayload(
  fields: PathSettingsFields,
  saved: PathSettingsFields
): UpdateLearningPathInput {
  const payload: UpdateLearningPathInput = {};
  const changedKeys = SETTINGS_KEYS.filter((key) => fields[key] !== saved[key]);

  for (const key of changedKeys) {
    assignPayloadValue(payload, key, fields);
  }

  return payload;
}

function assignPayloadValue(payload: UpdateLearningPathInput, key: PathSettingsKey, fields: PathSettingsFields) {
  switch (key) {
    case 'name':
      payload.name = fields.name.trim();
      break;
    case 'description':
      payload.description = fields.description.trim();
      break;
    case 'coverImage':
      payload.coverImage = fields.coverImage.trim() || null;
      break;
    case 'welcomeEmailMessage':
      payload.welcomeEmailMessage = fields.welcomeEmailMessage.trim() ? fields.welcomeEmailMessage : null;
      break;
    case 'slug':
      if (fields.slug.trim()) payload.slug = fields.slug.trim();
      break;
    default:
      payload[key] = fields[key];
  }
}

/**
 * Compares the path the store now holds with the values the form last saved. Every value that
 * changed elsewhere becomes the new saved value, and is copied into the form unless the user has
 * already edited that field.
 */
export function getExternalPathSettingsChanges(
  fields: PathSettingsFields,
  saved: PathSettingsFields,
  incoming: PathSettingsFields
): { fieldUpdates: Partial<PathSettingsFields>; savedUpdates: Partial<PathSettingsFields> } {
  const fieldUpdates: Partial<PathSettingsFields> = {};
  const savedUpdates: Partial<PathSettingsFields> = {};
  const changedKeys = SETTINGS_KEYS.filter((key) => incoming[key] !== saved[key]);

  for (const key of changedKeys) {
    Object.assign(savedUpdates, { [key]: incoming[key] });

    if (fields[key] === saved[key]) {
      Object.assign(fieldUpdates, { [key]: incoming[key] });
    }
  }

  return { fieldUpdates, savedUpdates };
}
