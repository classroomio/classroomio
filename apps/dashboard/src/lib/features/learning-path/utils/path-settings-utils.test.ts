import { describe, expect, it } from 'vitest';
import { buildPathSettingsPayload, getExternalPathSettingsChanges, isPathSettingsDirty } from './path-settings-utils';
import type { PathSettingsFields } from './types';

function createFields(overrides: Partial<PathSettingsFields> = {}): PathSettingsFields {
  return {
    name: 'Frontend Foundations',
    description: 'Learn the basics',
    coverImage: 'https://example.com/cover.png',
    welcomeEmailMessage: '',
    slug: 'frontend-foundations',
    selfEnrollment: true,
    sequentialUnlock: true,
    isPublished: false,
    isPrivate: false,
    ...overrides
  };
}

describe('buildPathSettingsPayload', () => {
  it('sends only the fields the user changed', () => {
    const saved = createFields();
    const fields = createFields({ coverImage: 'https://example.com/new.png' });

    expect(buildPathSettingsPayload(fields, saved)).toEqual({ coverImage: 'https://example.com/new.png' });
  });

  it('leaves isPublished out when only another field changed', () => {
    const saved = createFields({ isPublished: false });
    const fields = createFields({ isPublished: false, name: 'Frontend Foundations 2' });

    expect(buildPathSettingsPayload(fields, saved)).not.toHaveProperty('isPublished');
  });

  it('normalizes cleared and padded values', () => {
    const saved = createFields({ welcomeEmailMessage: 'Hi' });
    const fields = createFields({ name: '  Renamed  ', coverImage: '', welcomeEmailMessage: '   ' });

    expect(buildPathSettingsPayload(fields, saved)).toEqual({
      name: 'Renamed',
      coverImage: null,
      welcomeEmailMessage: null
    });
  });

  it('omits an emptied slug', () => {
    const saved = createFields();
    const fields = createFields({ slug: '' });

    expect(buildPathSettingsPayload(fields, saved)).toEqual({});
  });
});

describe('getExternalPathSettingsChanges', () => {
  it('adopts a publish made elsewhere when the form switch was untouched', () => {
    const saved = createFields({ isPublished: false });
    const fields = createFields({ isPublished: false, name: 'Edited title' });
    const incoming = createFields({ isPublished: true });

    const { fieldUpdates, savedUpdates } = getExternalPathSettingsChanges(fields, saved, incoming);

    expect(savedUpdates).toEqual({ isPublished: true });
    expect(fieldUpdates).toEqual({ isPublished: true });
  });

  it('keeps a value the user already edited', () => {
    const saved = createFields({ name: 'Original' });
    const fields = createFields({ name: 'Typed by user' });
    const incoming = createFields({ name: 'Renamed elsewhere' });

    const { fieldUpdates, savedUpdates } = getExternalPathSettingsChanges(fields, saved, incoming);

    expect(savedUpdates).toEqual({ name: 'Renamed elsewhere' });
    expect(fieldUpdates).toEqual({});
  });

  it('returns nothing when the path matches the saved values', () => {
    const saved = createFields();

    expect(getExternalPathSettingsChanges(createFields(), saved, createFields())).toEqual({
      fieldUpdates: {},
      savedUpdates: {}
    });
  });
});

describe('isPathSettingsDirty', () => {
  it('is false for equal values and true after an edit', () => {
    const saved = createFields();

    expect(isPathSettingsDirty(createFields(), saved)).toBe(false);
    expect(isPathSettingsDirty(createFields({ sequentialUnlock: false }), saved)).toBe(true);
  });
});
