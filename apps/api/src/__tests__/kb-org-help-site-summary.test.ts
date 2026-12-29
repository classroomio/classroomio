import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: vi.fn(),
  getOrganizationById: vi.fn(),
  getOrganizationByIdForUpdate: vi.fn(),
  updateOrganization: vi.fn()
}));

vi.mock('@cio/db/queries/kb/public-kb-page', () => ({
  getOrganizationIdBySiteName: vi.fn(),
  getPublicKbSiteByOrgSiteName: vi.fn(),
  organizationHasPublicKbPage: vi.fn()
}));

vi.mock('@cio/db/queries/kb/kb-page-search', () => ({ searchPublicKbPages: vi.fn() }));
vi.mock('@cio/db/queries/kb/kb-page-feedback', () => ({ listMostViewedKbPageIds: vi.fn() }));

vi.mock('@api/utils/redis/cached-read', () => ({
  cachedRead: vi.fn(async (_key: string, _ttl: number, compute: () => Promise<unknown>) => {
    const data = await compute();

    return { data, generatedAt: '2026-12-29T00:00:00.000Z' };
  })
}));

import { organizationHasPublicKbPage } from '@cio/db/queries/kb/public-kb-page';
import { cachedRead } from '@api/utils/redis/cached-read';
import { getOrgHelpSiteSummary } from '@api/services/kb/site';

describe('getOrgHelpSiteSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports the help site's address and name and whether anyone can read a page, cached per organization", async () => {
    vi.mocked(organizationHasPublicKbPage).mockResolvedValue(true);

    const summary = await getOrgHelpSiteSummary({
      id: 'org-1',
      settings: { kb: { site: { address: { path: 'support', name: 'Support Hub' } } } }
    });

    expect(summary).toEqual({ path: 'support', name: 'Support Hub', hasPublicPages: true });
    expect(organizationHasPublicKbPage).toHaveBeenCalledWith('org-1');
    expect(vi.mocked(cachedRead).mock.calls[0]?.slice(0, 2)).toEqual(['org-site:help-site:public:org-1', 300]);
  });

  it('falls back to the default address when the organization never configured a help site', async () => {
    vi.mocked(organizationHasPublicKbPage).mockResolvedValue(false);

    await expect(getOrgHelpSiteSummary({ id: 'org-2', settings: null })).resolves.toEqual({
      path: 'help',
      name: null,
      hasPublicPages: false
    });
  });
});
