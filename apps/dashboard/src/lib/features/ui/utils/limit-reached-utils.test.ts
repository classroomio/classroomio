import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { ErrorCodes } from '@cio/utils/constants';

import { limitReachedPrompt, closeLimitReachedPrompt } from '$lib/utils/store/limit-reached';
import {
  getLimitPromptBlockedReason,
  isTemplateLimitError,
  getLimitPromptAction,
  getLimitReachedResource,
  isLimitReachedError,
  showLimitReachedPromptForError
} from './limit-reached-utils';

describe('isLimitReachedError', () => {
  it.each(['UPGRADE_REQUIRED', 'STORAGE_LIMIT_REACHED', 'ORGANIZATION_LIMIT_REACHED'])('recognises %s', (code) => {
    expect(isLimitReachedError({ code })).toBe(true);
  });

  it('ignores other codes and errors without one', () => {
    expect(isLimitReachedError({ code: 'FORBIDDEN' })).toBe(false);
    expect(isLimitReachedError({})).toBe(false);
  });
});

describe('getLimitReachedResource', () => {
  it('uses the limit key the server sent in `field`', () => {
    expect(getLimitReachedResource({ code: 'UPGRADE_REQUIRED', field: 'courses' })).toBe('courses');
    expect(getLimitReachedResource({ code: 'UPGRADE_REQUIRED', field: 'teamMembers' })).toBe('teamMembers');
    expect(getLimitReachedResource({ code: 'UPGRADE_REQUIRED', field: 'students' })).toBe('students');
  });

  it('falls back to the limit the code implies', () => {
    expect(getLimitReachedResource({ code: 'STORAGE_LIMIT_REACHED' })).toBe('storageBytes');
    expect(getLimitReachedResource({ code: 'ORGANIZATION_LIMIT_REACHED' })).toBe('academies');
  });

  it('returns null for a feature gate that names no limit', () => {
    expect(getLimitReachedResource({ code: 'UPGRADE_REQUIRED' })).toBeNull();
    expect(getLimitReachedResource({ code: 'UPGRADE_REQUIRED', field: 'customDomain' })).toBeNull();
  });
});

describe('getLimitPromptAction', () => {
  it('offers the extra organization where the plan already allows several academies', () => {
    expect(getLimitPromptAction('academies', 'GROWTH')).toBe('buy_extra_organization');
  });

  it('offers an upgrade below the top self-serve plan', () => {
    expect(getLimitPromptAction('students', 'BASIC')).toBe('upgrade');
    expect(getLimitPromptAction('courses', 'BASIC')).toBe('upgrade');
    expect(getLimitPromptAction('academies', 'STARTER')).toBe('upgrade');
    expect(getLimitPromptAction(null, 'STARTER')).toBe('upgrade');
  });

  it('sends the top plan to sales', () => {
    expect(getLimitPromptAction('students', 'SCALE')).toBe('contact_sales');
  });
});

describe('getLimitPromptBlockedReason', () => {
  it('names a non-admin as admin only', () => {
    expect(
      getLimitPromptBlockedReason({ action: 'upgrade', isAdmin: false, isExtraOrganizationAddonConfigured: true })
    ).toBe('admin_only');
  });

  it('tells an admin the add-on is unavailable, not that they lack access', () => {
    expect(
      getLimitPromptBlockedReason({
        action: 'buy_extra_organization',
        isAdmin: true,
        isExtraOrganizationAddonConfigured: false
      })
    ).toBe('addon_unavailable');
  });

  it('blocks nothing for an admin with the add-on configured, or for sales', () => {
    expect(
      getLimitPromptBlockedReason({
        action: 'buy_extra_organization',
        isAdmin: true,
        isExtraOrganizationAddonConfigured: true
      })
    ).toBeNull();
    expect(
      getLimitPromptBlockedReason({
        action: 'contact_sales',
        isAdmin: false,
        isExtraOrganizationAddonConfigured: false
      })
    ).toBeNull();
  });
});

describe('isTemplateLimitError', () => {
  it('matches an upgrade-required error about templates only', () => {
    expect(isTemplateLimitError({ code: ErrorCodes.UPGRADE_REQUIRED, field: 'templates' })).toBe(true);
    expect(isTemplateLimitError({ code: ErrorCodes.UPGRADE_REQUIRED, field: 'courses' })).toBe(false);
    expect(isTemplateLimitError({ code: ErrorCodes.UPGRADE_REQUIRED, field: undefined })).toBe(false);
    expect(isTemplateLimitError({ code: ErrorCodes.STORAGE_LIMIT_REACHED, field: 'templates' })).toBe(false);
  });
});

describe('showLimitReachedPromptForError', () => {
  beforeEach(() => {
    closeLimitReachedPrompt();
  });

  it('opens the prompt for a limit-reached error and reports it handled', () => {
    expect(showLimitReachedPromptForError({ code: 'UPGRADE_REQUIRED', field: 'courses' })).toBe(true);
    expect(get(limitReachedPrompt)).toEqual({ resource: 'courses' });
  });

  it('opens the learner prompt when the server rejects an invite at the student limit', () => {
    expect(showLimitReachedPromptForError({ code: 'UPGRADE_REQUIRED', field: 'students' })).toBe(true);
    expect(get(limitReachedPrompt)).toEqual({ resource: 'students' });
  });

  it('leaves other errors to the caller', () => {
    expect(showLimitReachedPromptForError({ code: 'FORBIDDEN' })).toBe(false);
    expect(get(limitReachedPrompt)).toBeNull();
  });
});
