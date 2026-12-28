import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: vi.fn(),
  getOrganizationById: vi.fn(),
  updateOrganization: vi.fn()
}));

vi.mock('@cio/db/queries/kb/public-kb-page', () => ({
  getOrganizationIdBySiteName: vi.fn(),
  getPublicKbSiteByOrgSiteName: vi.fn()
}));

vi.mock('@cio/db/queries/kb/kb-page-search', () => ({
  searchPublicKbPages: vi.fn()
}));

vi.mock('@cio/db/queries/kb/kb-page-feedback', () => ({
  listMostViewedKbPageIds: vi.fn()
}));

import { listMostViewedKbPageIds } from '@cio/db/queries/kb/kb-page-feedback';
import { getOrganizationIdBySiteName, getPublicKbSiteByOrgSiteName } from '@cio/db/queries/kb/public-kb-page';
import { getPublicKbSiteService } from '@api/services/kb/site';

function page(id: string) {
  return {
    id,
    parentId: null,
    spaceId: 'space-1',
    title: id,
    slug: id,
    sortOrder: 0,
    icon: null,
    excerpt: '',
    updatedAt: '2026-12-01 00:00:00+00'
  };
}

describe('getPublicKbSiteService popular pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists only viewed pages that are on the help site, busiest first', async () => {
    vi.mocked(getOrganizationIdBySiteName).mockResolvedValue('org-1');
    vi.mocked(getPublicKbSiteByOrgSiteName).mockResolvedValue({
      readerScope: 'anonymous',
      hiddenMemberPageCount: 0,
      spaces: [],
      org: { id: 'org-1', name: 'Acme', siteName: 'acme', avatarUrl: null, landingTheme: null, kbSite: null },
      pages: [page('refunds'), page('invoices')]
    });
    vi.mocked(listMostViewedKbPageIds).mockResolvedValue(['invoices', 'refunds']);

    const site = await getPublicKbSiteService('acme', undefined);

    expect(listMostViewedKbPageIds).toHaveBeenCalledWith('org-1', ['refunds', 'invoices'], expect.any(String), 6);
    expect(site?.popularPageIds).toEqual(['invoices', 'refunds']);
    expect(site?.settings.address.path).toBe('help');
  });
});
