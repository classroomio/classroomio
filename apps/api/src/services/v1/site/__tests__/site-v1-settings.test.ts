import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertOrgAdmin: vi.fn(),
  getSiteByOrgId: vi.fn(),
  assertAssetsBelongToOrg: vi.fn(),
  updateSitePageSettingsService: vi.fn(),
  updateSiteChromeService: vi.fn(),
  runSitePublishChecks: vi.fn()
}));

vi.mock('@cio/db/queries/site', () => ({ getSiteByOrgId: mocks.getSiteByOrgId, listSitePages: vi.fn() }));
vi.mock('@api/services/site/context', () => ({ assertAssetsBelongToOrg: mocks.assertAssetsBelongToOrg }));
vi.mock('@api/services/site/pages', () => ({
  createSitePageService: vi.fn(),
  getSitePageDetail: vi.fn(),
  updateSitePageSettingsService: mocks.updateSitePageSettingsService
}));
vi.mock('@api/services/site/site', () => ({ updateSiteChromeService: mocks.updateSiteChromeService }));
vi.mock('@api/services/site/checks', () => ({ runSitePublishChecks: mocks.runSitePublishChecks }));
vi.mock('@api/services/v1/shared', async () => {
  const { AppError, ErrorCodes } = await import('@api/utils/errors');

  return {
    assertOrgAdmin: mocks.assertOrgAdmin,
    assertAutomationActor: (actorId: string | null) => {
      if (!actorId) throw new AppError('Automation actor is required', ErrorCodes.UNAUTHORIZED, 401);
    }
  };
});

import type { TSiteChrome } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { getPublicApiSiteChecksService } from '../checks';
import { getPublicApiSiteChromeService, setPublicApiSiteChromeService } from '../chrome';
import { updatePublicApiSitePageService } from '../pages';

const ORG_ID = 'org-1';
const ACTOR_ID = 'actor-1';
const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const ASSET_ID = '22222222-2222-4222-8222-222222222222';

const chrome = {
  header: { logo: { text: 'Acme' }, items: [], sticky: true, transparentOverHero: false },
  announcement: { enabled: false, tone: 'dark', dismissible: true },
  footer: { brand: { socials: [] }, columns: [] },
  cookieBanner: { enabled: false },
  floatingContact: { enabled: false, channel: 'whatsapp' },
  profile: { sameAs: [] }
} as unknown as TSiteChrome;

const pageDetail = {
  id: PAGE_ID,
  siteId: 'site-1',
  kind: 'CUSTOM',
  slug: 'about-us',
  title: 'About us',
  seo: { description: 'Who we are' },
  showInNav: true,
  access: 'public',
  status: 'DRAFT',
  draftVersion: 4,
  position: 2,
  draftDocument: { version: 1, sections: [] },
  blockItems: {},
  updatedAt: 'now'
};

const checks = {
  errors: [{ code: 'BROKEN_PAGE_LINK', pageId: PAGE_ID, blockId: null, detail: 'pricing' }],
  warnings: [{ code: 'EMPTY_SEO_DESCRIPTION', pageId: PAGE_ID, blockId: null, detail: null }]
};

const SERVICES = [
  ['update_site_page', () => updatePublicApiSitePageService(ORG_ID, ACTOR_ID, PAGE_ID, { title: 'About us' })],
  ['get_site_chrome', () => getPublicApiSiteChromeService(ORG_ID, ACTOR_ID)],
  ['set_site_chrome', () => setPublicApiSiteChromeService(ORG_ID, ACTOR_ID, chrome)],
  ['get_site_checks', () => getPublicApiSiteChecksService(ORG_ID, ACTOR_ID)]
] as const;

function expectNoDashboardCall() {
  expect(mocks.updateSitePageSettingsService).not.toHaveBeenCalled();
  expect(mocks.updateSiteChromeService).not.toHaveBeenCalled();
  expect(mocks.runSitePublishChecks).not.toHaveBeenCalled();
}

describe('public API site settings, chrome and checks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertOrgAdmin.mockResolvedValue(undefined);
    mocks.getSiteByOrgId.mockResolvedValue({ id: 'site-1', draftChrome: chrome });
    mocks.assertAssetsBelongToOrg.mockResolvedValue(undefined);
    mocks.updateSitePageSettingsService.mockResolvedValue(pageDetail);
    mocks.updateSiteChromeService.mockImplementation(async (_orgId: string, draftChrome: TSiteChrome) => ({
      draftChrome
    }));
    mocks.runSitePublishChecks.mockResolvedValue(checks);
  });

  it.each(SERVICES)('refuses a key creator who is not an org admin on %s', async (_name, call) => {
    mocks.assertOrgAdmin.mockRejectedValue(new AppError('not admin', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403));

    await expect(call()).rejects.toMatchObject({ statusCode: 403 });
    expectNoDashboardCall();
  });

  it.each(SERVICES)('answers SITE_NOT_FOUND on %s when the org has not set up Site Builder', async (_name, call) => {
    mocks.getSiteByOrgId.mockResolvedValue(null);

    await expect(call()).rejects.toMatchObject({ code: ErrorCodes.SITE_NOT_FOUND, statusCode: 404 });
    expectNoDashboardCall();
  });

  describe('update_site_page', () => {
    it('refuses a key without a creator before looking anything up', async () => {
      await expect(updatePublicApiSitePageService(ORG_ID, null, PAGE_ID, { title: 'About' })).rejects.toMatchObject({
        statusCode: 401
      });
      expect(mocks.getSiteByOrgId).not.toHaveBeenCalled();
    });

    it('changes the settings through the dashboard service as the key creator and returns the page', async () => {
      const result = await updatePublicApiSitePageService(ORG_ID, ACTOR_ID, PAGE_ID, {
        slug: 'about-us',
        showInNav: true,
        createRedirect: true
      });

      expect(mocks.updateSitePageSettingsService).toHaveBeenCalledWith(ORG_ID, PAGE_ID, ACTOR_ID, {
        slug: 'about-us',
        showInNav: true,
        createRedirect: true
      });
      expect(result).toMatchObject({ id: PAGE_ID, slug: 'about-us', seo: { description: 'Who we are' } });
      expect(result.document).toEqual(pageDetail.draftDocument);
      expect(result).not.toHaveProperty('draftDocument');
      expect(result).not.toHaveProperty('siteId');
    });

    it('does not redirect the old slug unless asked', async () => {
      await updatePublicApiSitePageService(ORG_ID, ACTOR_ID, PAGE_ID, { slug: 'about-us' });

      expect(mocks.updateSitePageSettingsService.mock.calls[0]![3]).toEqual({
        slug: 'about-us',
        createRedirect: false
      });
    });

    it('refuses an SEO image from another organization and changes nothing', async () => {
      const seo = { ogImage: { url: 'https://cdn.example/x.png', alt: '', assetId: ASSET_ID } };

      mocks.assertAssetsBelongToOrg.mockRejectedValue(new AppError('asset', ErrorCodes.SITE_ASSET_NOT_FOUND, 422));

      await expect(updatePublicApiSitePageService(ORG_ID, ACTOR_ID, PAGE_ID, { seo })).rejects.toMatchObject({
        code: ErrorCodes.SITE_ASSET_NOT_FOUND
      });
      expect(mocks.assertAssetsBelongToOrg).toHaveBeenCalledWith(ORG_ID, seo);
      expect(mocks.updateSitePageSettingsService).not.toHaveBeenCalled();
    });

    it('passes on the plan error of a learners-only page', async () => {
      mocks.updateSitePageSettingsService.mockRejectedValue(
        new AppError('Learners-only pages require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403)
      );

      await expect(
        updatePublicApiSitePageService(ORG_ID, ACTOR_ID, PAGE_ID, { access: 'learners' })
      ).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED, statusCode: 403 });
    });
  });

  describe('chrome', () => {
    it('returns the working chrome without creating a site', async () => {
      expect(await getPublicApiSiteChromeService(ORG_ID, ACTOR_ID)).toEqual({ chrome });
    });

    it('replaces the chrome through the dashboard service and returns what it saved', async () => {
      const result = await setPublicApiSiteChromeService(ORG_ID, ACTOR_ID, chrome);

      expect(mocks.updateSiteChromeService).toHaveBeenCalledWith(ORG_ID, chrome);
      expect(result).toEqual({ chrome });
    });

    it('passes on an invalid chrome error and its code', async () => {
      mocks.updateSiteChromeService.mockRejectedValue(new AppError('bad', ErrorCodes.SITE_DOCUMENT_INVALID, 422));

      await expect(setPublicApiSiteChromeService(ORG_ID, ACTOR_ID, chrome)).rejects.toMatchObject({
        code: ErrorCodes.SITE_DOCUMENT_INVALID,
        statusCode: 422
      });
    });
  });

  describe('get_site_checks', () => {
    it('returns the dashboard pre-publish checks', async () => {
      expect(await getPublicApiSiteChecksService(ORG_ID, ACTOR_ID)).toEqual(checks);
      expect(mocks.runSitePublishChecks).toHaveBeenCalledWith(ORG_ID);
    });
  });
});
