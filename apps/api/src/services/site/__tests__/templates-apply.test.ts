import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  listSitePages: vi.fn(),
  updateSitePageDraft: vi.fn(),
  updateSiteChrome: vi.fn(),
  deleteSitePage: vi.fn(),
  createSitePage: vi.fn(),
  updateSiteTheme: vi.fn(),
  requireSite: vi.fn(),
  isSitePaidOrg: vi.fn(),
  updateSiteThemeService: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: mocks.transaction }
}));
vi.mock('@cio/db/queries/site', () => ({
  createSitePage: mocks.createSitePage,
  deleteSitePage: mocks.deleteSitePage,
  listSitePages: mocks.listSitePages,
  updateSiteChrome: mocks.updateSiteChrome,
  updateSitePageDraft: mocks.updateSitePageDraft,
  updateSiteTheme: mocks.updateSiteTheme
}));
vi.mock('../context', () => ({
  assertSitePaid: (isPaid: boolean, message: string) => {
    if (!isPaid) throw Object.assign(new Error(message), { code: 'UPGRADE_REQUIRED', statusCode: 403 });
  },
  isSitePaidOrg: mocks.isSitePaidOrg,
  requireSite: mocks.requireSite
}));
vi.mock('../site', () => ({ updateSiteThemeService: mocks.updateSiteThemeService }));

import { SITE_STARTER_KIT_IDS, getSiteStarterKitCopyKeys } from '@cio/utils/site-builder';
import { ZSiteChrome } from '@cio/utils/validation/site';
import { ErrorCodes } from '@api/utils/errors';
import { applySiteTemplateService } from '../templates';

const homePage = { id: 'page-home', kind: 'HOME', slug: '', draftVersion: 3 };
const customPage = { id: 'page-custom', kind: 'CUSTOM', slug: 'old-offer', draftVersion: 1 };
const catalogPage = { id: 'page-catalog', kind: 'CATALOG', slug: 'courses', draftVersion: 1 };
const draftChrome = ZSiteChrome.parse({
  header: {
    items: [
      { id: 'nav-courses', kind: 'link', label: 'Courses', link: { kind: 'page', value: 'courses' } },
      { id: 'nav-old', kind: 'link', label: 'Old offer', link: { kind: 'page', value: 'old-offer' } }
    ]
  }
});

function headerPageSlugs(chrome: {
  header: { items: Array<{ kind: string; link?: { kind: string; value: string } }> };
}) {
  return chrome.header.items.flatMap((item) =>
    item.kind === 'link' && item.link?.kind === 'page' ? [item.link.value] : []
  );
}

function copyFor(kitId: (typeof SITE_STARTER_KIT_IDS)[number]) {
  return Object.fromEntries(getSiteStarterKitCopyKeys(kitId).map((key) => [key, 'Sample ' + key.split('.').pop()]));
}

describe('applySiteTemplateService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireSite.mockResolvedValue({ id: 'site-1', draftChrome });
    mocks.isSitePaidOrg.mockResolvedValue(true);
    mocks.listSitePages.mockResolvedValue([homePage, catalogPage, customPage]);
    mocks.transaction.mockImplementation(async (callback: (tx: object) => unknown) => callback({}));
    mocks.updateSiteThemeService.mockResolvedValue({ theme: { preset: 'bold', overrides: {} } });
  });

  it('only swaps the theme in theme mode and leaves pages alone', async () => {
    const result = await applySiteTemplateService('org-1', 'profile-1', { mode: 'theme', preset: 'bold' });

    expect(result).toEqual({ theme: { preset: 'bold', overrides: {} }, replacedPages: false });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.createSitePage).not.toHaveBeenCalled();
    expect(mocks.deleteSitePage).not.toHaveBeenCalled();
  });

  it('replaces the home page and every custom page with the kit, keeping system pages', async () => {
    await applySiteTemplateService('org-1', 'profile-1', {
      mode: 'replace',
      kit: 'career-academy',
      copy: copyFor('career-academy')
    });

    expect(mocks.updateSitePageDraft).toHaveBeenCalledWith(
      expect.objectContaining({ pageId: 'page-home', expectedVersion: 3 }),
      expect.anything()
    );
    expect(mocks.deleteSitePage).toHaveBeenCalledTimes(1);
    expect(mocks.deleteSitePage).toHaveBeenCalledWith('site-1', 'page-custom', expect.anything());
    expect(mocks.createSitePage).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'CUSTOM', slug: 'programmes', siteId: 'site-1' }),
      expect.anything()
    );
    expect(mocks.updateSiteTheme).toHaveBeenCalledWith('site-1', { preset: 'saas', overrides: {} }, expect.anything());
  });

  it('drops header links to removed pages and links the kit pages shown in navigation', async () => {
    await applySiteTemplateService('org-1', 'profile-1', {
      mode: 'replace',
      kit: 'career-academy',
      copy: copyFor('career-academy')
    });

    const [siteId, chrome] = mocks.updateSiteChrome.mock.calls[0];
    const slugs = headerPageSlugs(chrome);

    expect(siteId).toBe('site-1');
    expect(slugs).toContain('courses');
    expect(slugs).toContain('programmes');
    expect(slugs).not.toContain('old-offer');
  });

  it('writes the supplied copy as the page text', async () => {
    await applySiteTemplateService('org-1', 'profile-1', {
      mode: 'replace',
      kit: 'single-course',
      copy: { ...copyFor('single-course'), 'site.kits.single.hero.title': 'Dein Kurs' }
    });

    const homeDocument = mocks.updateSitePageDraft.mock.calls[0][0].document;

    expect(JSON.stringify(homeDocument)).toContain('Dein Kurs');
    expect(JSON.stringify(homeDocument)).not.toContain('site.kits.');
  });

  it('starts blank with an empty home page and no extra pages', async () => {
    await applySiteTemplateService('org-1', 'profile-1', { mode: 'replace', kit: 'blank', copy: {} });

    expect(mocks.updateSitePageDraft.mock.calls[0][0].document.sections).toEqual([]);
    expect(mocks.createSitePage).not.toHaveBeenCalled();
    expect(mocks.deleteSitePage).toHaveBeenCalledWith('site-1', 'page-custom', expect.anything());
  });

  it('needs a paid plan to replace pages', async () => {
    mocks.isSitePaidOrg.mockResolvedValue(false);

    await expect(
      applySiteTemplateService('org-1', 'profile-1', { mode: 'replace', kit: 'blank', copy: {} })
    ).rejects.toMatchObject({ code: 'UPGRADE_REQUIRED' });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('rejects a kit when its copy lacks a key, before touching any page', async () => {
    await expect(
      applySiteTemplateService('org-1', 'profile-1', { mode: 'replace', kit: 'creator-school', copy: {} })
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR, statusCode: 422 });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
