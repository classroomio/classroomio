import { describe, expect, it } from 'vitest';

import { getOrgSiteSubdomain, isCustomOrgSiteHost } from '../src/functions/org-site-host';

describe('getOrgSiteSubdomain', () => {
  it('returns the tenant label under the app host', () => {
    expect(getOrgSiteSubdomain(new URL('https://acme.example.com/x'), 'example.com')).toBe('acme');
    expect(getOrgSiteSubdomain(new URL('https://example.com/x'), 'example.com')).toBeNull();
    expect(getOrgSiteSubdomain(new URL('https://acme.other.com/x'), 'example.com')).toBeNull();
    expect(getOrgSiteSubdomain(new URL('https://acme.example.com/x'), undefined)).toBeNull();
  });
});

describe('isCustomOrgSiteHost', () => {
  it('treats owned, local and first-party-listed hosts correctly', () => {
    const config = { appHost: 'example.com', firstPartyHosts: 'academy.classroomio.com' };

    expect(isCustomOrgSiteHost(new URL('https://learn.acme.org/'), config)).toBe(true);
    expect(isCustomOrgSiteHost(new URL('https://acme.example.com/'), config)).toBe(false);
    expect(isCustomOrgSiteHost(new URL('https://acme.myclassroomio.com/'), config)).toBe(false);
    expect(isCustomOrgSiteHost(new URL('http://localhost:5173/'), config)).toBe(false);
    expect(isCustomOrgSiteHost(new URL('https://academy.classroomio.com/'), config)).toBe(true);
  });
});
