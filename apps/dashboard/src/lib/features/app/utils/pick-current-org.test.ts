import { describe, expect, it, vi } from 'vitest';

import { ROLE } from '@cio/utils/constants';
import type { AccountOrg } from '$features/app/types';

import { pickCurrentOrg } from './pick-current-org';

vi.mock('$env/static/public', () => ({ PUBLIC_IS_SELFHOSTED: 'false' }));
vi.mock('$lib/utils/store/org', () => ({
  isOrgManagerRole: (roleId: number) => roleId === 1 || roleId === 2
}));

function buildOrg(id: string, siteName: string, roleId: number): AccountOrg {
  return { id, siteName, roleId } as AccountOrg;
}

const emptyOrg = buildOrg('', '', 0);
const managedOrg = buildOrg('org-admin', 'clashmar-developers', ROLE.ADMIN);
const academyOrg = buildOrg('org-academy', 'clashmario-academy', ROLE.STUDENT);

describe('pickCurrentOrg', () => {
  it('returns the membership matching the org site', () => {
    const result = pickCurrentOrg({
      organizations: [managedOrg, academyOrg],
      params: { isOrgSite: true, orgSiteName: 'clashmario-academy', orgId: 'org-academy' },
      urlResolvedOrg: emptyOrg,
      lastOrgSiteName: 'clashmar-developers'
    });

    expect(result).toBe(academyOrg);
  });

  it('keeps the host org for a non-member on an org site', () => {
    const hostOrg = buildOrg('org-academy', 'clashmario-academy', 0);

    const result = pickCurrentOrg({
      organizations: [managedOrg],
      params: { isOrgSite: true, orgSiteName: 'clashmario-academy', orgId: 'org-academy' },
      urlResolvedOrg: hostOrg,
      lastOrgSiteName: 'clashmar-developers'
    });

    expect(result).toBe(hostOrg);
  });

  it('never falls back to a managed org on an org site whose org is unresolved', () => {
    const result = pickCurrentOrg({
      organizations: [managedOrg, academyOrg],
      params: { isOrgSite: true, orgSiteName: '', orgId: null },
      urlResolvedOrg: emptyOrg,
      lastOrgSiteName: 'clashmar-developers'
    });

    expect(result).toBeUndefined();
  });

  it('prefers the last used managed org on the admin host', () => {
    const otherManagedOrg = buildOrg('org-other', 'other', ROLE.ADMIN);

    const result = pickCurrentOrg({
      organizations: [managedOrg, otherManagedOrg, academyOrg],
      params: { isOrgSite: false, orgSiteName: '', orgId: null },
      urlResolvedOrg: emptyOrg,
      lastOrgSiteName: 'other'
    });

    expect(result).toBe(otherManagedOrg);
  });
});
