import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ isKbAskAiEnabled: vi.fn() }));

vi.mock('@api/utils/kb-ask-ai', () => ({ isKbAskAiEnabled: mocks.isKbAskAiEnabled }));

vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: vi.fn(),
  getOrganizationById: vi.fn(),
  updateOrganization: vi.fn()
}));

vi.mock('@cio/db/queries/kb/public-kb-page', () => ({
  getOrganizationIdBySiteName: vi.fn(),
  getPublicKbSiteByOrgSiteName: vi.fn()
}));

vi.mock('@cio/db/queries/kb/kb-page-search', () => ({ searchPublicKbPages: vi.fn() }));

vi.mock('@cio/db/queries/kb/kb-page-feedback', () => ({ listMostViewedKbPageIds: vi.fn() }));

import { listMostViewedKbPageIds } from '@cio/db/queries/kb/kb-page-feedback';
import { getOrganizationIdBySiteName, getPublicKbSiteByOrgSiteName } from '@cio/db/queries/kb/public-kb-page';
import { getPublicKbSiteService } from '@api/services/kb/site';

const ORG_ID = 'org-1';

describe('getPublicKbSiteService Ask AI visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOrganizationIdBySiteName).mockResolvedValue(ORG_ID);
    vi.mocked(listMostViewedKbPageIds).mockResolvedValue([]);
    vi.mocked(getPublicKbSiteByOrgSiteName).mockResolvedValue({
      readerScope: 'anonymous',
      hiddenMemberPageCount: 0,
      spaces: [],
      pages: [],
      org: {
        id: ORG_ID,
        name: 'Acme',
        siteName: 'acme',
        avatarUrl: null,
        landingTheme: null,
        kbSite: { features: { askAi: true } }
      }
    });
  });

  it('hides Ask AI from a visitor outside the organization while the switch is off', async () => {
    mocks.isKbAskAiEnabled.mockReturnValue(false);

    const site = await getPublicKbSiteService('acme', {});

    expect(site?.settings.features.askAi).toBe(false);
  });

  it('keeps Ask AI for a signed-in member while the switch is off', async () => {
    mocks.isKbAskAiEnabled.mockReturnValue(false);

    const site = await getPublicKbSiteService('acme', { [ORG_ID]: 3 });

    expect(site?.settings.features.askAi).toBe(true);
  });

  it('shows the saved setting to every visitor once the switch is on', async () => {
    mocks.isKbAskAiEnabled.mockReturnValue(true);

    const site = await getPublicKbSiteService('acme', {});

    expect(site?.settings.features.askAi).toBe(true);
  });
});
