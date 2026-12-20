import { describe, expect, it } from 'vitest';
import type { AccountOrg } from '$features/app/types';
import type { NormalizedApiError } from '$lib/utils/services/api/errors';

import {
  ADD_ORGANIZATION_PARAM,
  buildAddOrganizationPath,
  findPrimaryManagedOrg,
  getListOrganizationsErrorMessage,
  hasAddOrganizationRequest,
  stripAddOrganizationParam
} from './add-organization-utils';

const primary = { id: 'org-primary', siteName: 'acme', parentOrganizationId: null } as AccountOrg;
const secondary = { id: 'org-kids', siteName: 'brightpath-kids', parentOrganizationId: 'org-primary' } as AccountOrg;
const unrelated = { id: 'org-other', siteName: 'other', parentOrganizationId: null } as AccountOrg;

describe('findPrimaryManagedOrg', () => {
  it('returns the parent org of a secondary organization', () => {
    expect(findPrimaryManagedOrg(secondary, [unrelated, primary, secondary])).toBe(primary);
  });

  it('returns null when the current org is already primary', () => {
    expect(findPrimaryManagedOrg(primary, [primary, secondary])).toBeNull();
  });

  it('returns null when the user does not manage the primary org', () => {
    expect(findPrimaryManagedOrg(secondary, [secondary, unrelated])).toBeNull();
  });
});

describe('buildAddOrganizationPath', () => {
  it('points at the org dashboard with the add-organization request', () => {
    expect(buildAddOrganizationPath('acme')).toBe(`/org/acme?${ADD_ORGANIZATION_PARAM}=true`);
  });
});

describe('hasAddOrganizationRequest', () => {
  it('is true only for the explicit true value', () => {
    expect(hasAddOrganizationRequest(new URLSearchParams(`${ADD_ORGANIZATION_PARAM}=true`))).toBe(true);
    expect(hasAddOrganizationRequest(new URLSearchParams(`${ADD_ORGANIZATION_PARAM}=1`))).toBe(false);
    expect(hasAddOrganizationRequest(new URLSearchParams(''))).toBe(false);
  });
});

describe('stripAddOrganizationParam', () => {
  it('removes the param and keeps the rest of the URL', () => {
    const url = new URL(`https://app.test/org/acme?tab=1&${ADD_ORGANIZATION_PARAM}=true#top`);

    expect(stripAddOrganizationParam(url)).toBe('/org/acme?tab=1#top');
  });

  it('returns a bare path when the param was the only one', () => {
    expect(stripAddOrganizationParam(new URL(`https://app.test/org/acme?${ADD_ORGANIZATION_PARAM}=true`))).toBe(
      '/org/acme'
    );
  });

  it('returns null when the param is absent', () => {
    expect(stripAddOrganizationParam(new URL('https://app.test/org/acme?tab=1'))).toBeNull();
  });
});

describe('getListOrganizationsErrorMessage', () => {
  const error = (fields: Partial<NormalizedApiError>): NormalizedApiError => ({ message: '', raw: null, ...fields });

  it('uses the translated message for a secondary organization', () => {
    expect(getListOrganizationsErrorMessage(error({ code: 'NOT_PRIMARY_ORGANIZATION', message: 'Forbidden' }))).toBe(
      'snackbar.account.not_primary_organization'
    );
  });

  it('shows the API message for other errors', () => {
    expect(getListOrganizationsErrorMessage(error({ code: 'UNAUTHORIZED', message: 'Session expired' }))).toBe(
      'Session expired'
    );
  });

  it('falls back to the generic message', () => {
    expect(getListOrganizationsErrorMessage(null)).toBe('snackbar.something');
    expect(getListOrganizationsErrorMessage(error({}))).toBe('snackbar.something');
  });
});
