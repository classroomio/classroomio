import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireSite: vi.fn(),
  requireSitePage: vi.fn(),
  isSitePaidOrg: vi.fn(),
  assertAssetsBelongToOrg: vi.fn(),
  updateSitePageDraft: vi.fn(),
  deleteSiteBlockItemsExcept: vi.fn(),
  listSitePages: vi.fn(),
  getSitePageBySlug: vi.fn(),
  createSitePage: vi.fn(),
  listOrgCourseIdsAmong: vi.fn(),
  replaceSiteBlockItems: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: (callback: (tx: object) => unknown) => callback({}) } }));
vi.mock('@cio/db/queries/site', () => ({
  updateSitePageDraft: mocks.updateSitePageDraft,
  deleteSiteBlockItemsExcept: mocks.deleteSiteBlockItemsExcept,
  listSitePages: mocks.listSitePages,
  getSitePageBySlug: mocks.getSitePageBySlug,
  getSitePostBySlug: vi.fn().mockResolvedValue(null),
  createSitePage: mocks.createSitePage,
  listOrgCourseIdsAmong: mocks.listOrgCourseIdsAmong,
  replaceSiteBlockItems: mocks.replaceSiteBlockItems,
  listSiteBlockItems: vi.fn().mockResolvedValue([]),
  copySiteBlockItems: vi.fn(),
  deleteSiteRedirectByFromPath: vi.fn(),
  deleteSitePage: vi.fn(),
  repointSiteRedirects: vi.fn(),
  updateSitePageSettings: vi.fn(),
  upsertSiteRedirect: vi.fn()
}));
vi.mock('../context', async () => {
  const { AppError, ErrorCodes } = await import('@api/utils/errors');

  return {
    requireSite: mocks.requireSite,
    requireSitePage: mocks.requireSitePage,
    isSitePaidOrg: mocks.isSitePaidOrg,
    assertAssetsBelongToOrg: mocks.assertAssetsBelongToOrg,
    assertSitePaid: (isPaid: boolean, message: string) => {
      if (!isPaid) throw new AppError(message, ErrorCodes.UPGRADE_REQUIRED, 403);
    }
  };
});

import type { TSitePageDocument } from '@cio/utils/validation/site';
import { ErrorCodes } from '@api/utils/errors';
import { replaceSiteBlockItemsService } from '../block-items';
import { saveSitePageDraft } from '../draft';
import { createSitePageService } from '../pages';

const emptyDocument = { version: 1 as const, sections: [] };
const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG_COURSE_ID = '22222222-2222-4222-8222-222222222222';

function documentWithBlock(blockId: string, type: string, props: object): TSitePageDocument {
  return {
    version: 1 as const,
    sections: [
      {
        id: 'sec1',
        kind: 'section' as const,
        style: { background: 'none' as const, paddingY: { desktop: 'md' as const }, width: 'contained' as const },
        columns: [
          { id: 'col1', kind: 'column' as const, blocks: [{ id: blockId, kind: 'block' as const, type, props }] }
        ]
      }
    ]
  } as unknown as TSitePageDocument;
}

describe('site page services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireSite.mockResolvedValue({ id: 'site-1' });
    mocks.isSitePaidOrg.mockResolvedValue(true);
    mocks.assertAssetsBelongToOrg.mockResolvedValue(undefined);
    mocks.listSitePages.mockResolvedValue([]);
    mocks.getSitePageBySlug.mockResolvedValue(null);
  });

  it('answers SITE_DRAFT_CONFLICT (409) when the expected version is stale', async () => {
    mocks.requireSitePage.mockResolvedValue({ id: 'page-1', draftDocument: emptyDocument });
    mocks.updateSitePageDraft.mockResolvedValue(null);

    await expect(
      saveSitePageDraft('org-1', 'page-1', 'user-1', { document: emptyDocument, expectedVersion: 3 })
    ).rejects.toMatchObject({ code: ErrorCodes.SITE_DRAFT_CONFLICT, statusCode: 409 });

    expect(mocks.deleteSiteBlockItemsExcept).not.toHaveBeenCalled();
  });

  it('rejects a draft that fails the document schema with SITE_DOCUMENT_INVALID', async () => {
    mocks.requireSitePage.mockResolvedValue({ id: 'page-1', draftDocument: emptyDocument });

    await expect(
      saveSitePageDraft('org-1', 'page-1', 'user-1', {
        document: { version: 2, sections: [] } as never,
        expectedVersion: 1
      })
    ).rejects.toMatchObject({ code: ErrorCodes.SITE_DOCUMENT_INVALID, statusCode: 422 });

    expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
  });

  it('strips script tags from rich text before storing the draft', async () => {
    mocks.requireSitePage.mockResolvedValue({ id: 'page-1', draftDocument: emptyDocument });
    mocks.updateSitePageDraft.mockResolvedValue({ draftVersion: 2, updatedAt: 'now' });

    await saveSitePageDraft('org-1', 'page-1', 'user-1', {
      document: documentWithBlock('b1', 'rich-text', { html: '<p>Hi</p><script>alert(1)</script>' }),
      expectedVersion: 1
    });

    const stored = JSON.stringify(mocks.updateSitePageDraft.mock.calls[0][0].document);

    expect(stored).toContain('Hi');
    expect(stored).not.toContain('script');
  });

  it('refuses a reserved slug on page creation', async () => {
    await expect(
      createSitePageService('org-1', 'user-1', {
        title: 'Login',
        slug: 'login',
        seo: {},
        showInNav: false,
        access: 'public',
        source: { kind: 'blank' }
      })
    ).rejects.toMatchObject({ code: ErrorCodes.SITE_SLUG_RESERVED, statusCode: 422 });

    expect(mocks.createSitePage).not.toHaveBeenCalled();
  });

  it('refuses a slug another page already uses with SITE_SLUG_TAKEN (409)', async () => {
    mocks.getSitePageBySlug.mockResolvedValue({ id: 'other' });

    await expect(
      createSitePageService('org-1', 'user-1', {
        title: 'About',
        slug: 'about',
        seo: {},
        showInNav: false,
        access: 'public',
        source: { kind: 'blank' }
      })
    ).rejects.toMatchObject({ code: ErrorCodes.SITE_SLUG_TAKEN, statusCode: 409 });
  });

  it('rejects a course id that belongs to another org', async () => {
    mocks.requireSitePage.mockResolvedValue({
      id: 'page-1',
      draftDocument: documentWithBlock('grid1', 'course-grid', {})
    });
    mocks.listOrgCourseIdsAmong.mockResolvedValue([COURSE_ID]);

    await expect(
      replaceSiteBlockItemsService('org-1', 'page-1', 'grid1', [COURSE_ID, OTHER_ORG_COURSE_ID])
    ).rejects.toMatchObject({ code: ErrorCodes.SITE_COURSE_NOT_FOUND, statusCode: 422 });

    expect(mocks.replaceSiteBlockItems).not.toHaveBeenCalled();
  });

  it('rejects hand-picked items for a block that is not in the draft', async () => {
    mocks.requireSitePage.mockResolvedValue({ id: 'page-1', draftDocument: emptyDocument });

    await expect(replaceSiteBlockItemsService('org-1', 'page-1', 'missing', [COURSE_ID])).rejects.toMatchObject({
      code: ErrorCodes.SITE_BLOCK_NOT_FOUND,
      statusCode: 404
    });
  });
});
