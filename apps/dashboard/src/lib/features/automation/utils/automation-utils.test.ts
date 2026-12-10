import { describe, expect, it } from 'vitest';

import {
  DEFAULT_API_KEY_SCOPE_SELECTION,
  getApiKeyAccessBadges,
  getApiKeyScopes,
  setDataPiiScope,
  setDataReadScope
} from './automation-utils';

describe('API key scopes', () => {
  it('defaults to full access, as keys had before', () => {
    expect(getApiKeyScopes(DEFAULT_API_KEY_SCOPE_SELECTION)).toEqual(['public_api:*']);
  });

  it('ticks data:read when personal data is ticked', () => {
    const selection = setDataPiiScope(DEFAULT_API_KEY_SCOPE_SELECTION, true);

    expect(selection).toEqual({ fullAccess: true, dataRead: true, dataPii: true });
    expect(getApiKeyScopes(selection)).toEqual(['public_api:*', 'data:read', 'data:read:pii']);
  });

  it('unticks personal data when data:read is unticked', () => {
    const withPii = setDataPiiScope(DEFAULT_API_KEY_SCOPE_SELECTION, true);

    expect(setDataReadScope(withPii, false)).toEqual({ fullAccess: true, dataRead: false, dataPii: false });
  });

  it('keeps data:read when personal data is unticked', () => {
    const withPii = setDataPiiScope(DEFAULT_API_KEY_SCOPE_SELECTION, true);

    expect(setDataPiiScope(withPii, false)).toEqual({ fullAccess: true, dataRead: true, dataPii: false });
  });

  it('makes a data-only key without full access', () => {
    const selection = setDataReadScope({ ...DEFAULT_API_KEY_SCOPE_SELECTION, fullAccess: false }, true);

    expect(getApiKeyScopes(selection)).toEqual(['data:read']);
  });

  it('selects nothing when every box is unticked', () => {
    expect(getApiKeyScopes({ fullAccess: false, dataRead: false, dataPii: false })).toEqual([]);
  });

  it.each([
    [['public_api:*'], ['full_access']],
    [['data:read'], ['data']],
    [['data:read', 'data:read:pii'], ['data_pii']],
    [
      ['public_api:*', 'data:read'],
      ['full_access', 'data']
    ],
    [['course:read'], []],
    [null, []]
  ])('shows %j as %j', (scopes, badges) => {
    expect(getApiKeyAccessBadges(scopes)).toEqual(badges);
  });
});
