import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertOrgAdmin: vi.fn(),
  getSiteByOrgId: vi.fn(),
  requireSite: vi.fn(),
  requireSitePage: vi.fn(),
  isSitePaidOrg: vi.fn(),
  assertAssetsBelongToOrg: vi.fn(),
  updateSitePageDraft: vi.fn(),
  deleteSiteBlockItemsExcept: vi.fn(),
  replaceSiteBlockItems: vi.fn(),
  listOrgCourseIdsAmong: vi.fn(),
  listSitePages: vi.fn(),
  getSitePageBySlug: vi.fn(),
  createSitePage: vi.fn(),
  updateSiteTheme: vi.fn(),
  listSiteBlockItems: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: (callback: (tx: object) => unknown) => callback({}) } }));
vi.mock('@cio/db/queries/organization', () => ({ getOrganizationById: vi.fn() }));
vi.mock('@cio/db/queries/site', () => ({
  getSiteByOrgId: mocks.getSiteByOrgId,
  updateSitePageDraft: mocks.updateSitePageDraft,
  deleteSiteBlockItemsExcept: mocks.deleteSiteBlockItemsExcept,
  replaceSiteBlockItems: mocks.replaceSiteBlockItems,
  listOrgCourseIdsAmong: mocks.listOrgCourseIdsAmong,
  listSitePages: mocks.listSitePages,
  getSitePageBySlug: mocks.getSitePageBySlug,
  createSitePage: mocks.createSitePage,
  updateSiteTheme: mocks.updateSiteTheme,
  listSiteBlockItems: mocks.listSiteBlockItems,
  copySiteBlockItems: vi.fn(),
  deleteSiteRedirectByFromPath: vi.fn(),
  deleteSitePage: vi.fn(),
  repointSiteRedirects: vi.fn(),
  updateSitePageSettings: vi.fn(),
  upsertSiteRedirect: vi.fn(),
  countSitePagesByKind: vi.fn(),
  createSiteIfMissing: vi.fn(),
  updateSiteChrome: vi.fn()
}));
vi.mock('@api/services/site/context', async () => {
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
vi.mock('@api/services/v1/shared', async () => {
  const { AppError, ErrorCodes } = await import('@api/utils/errors');

  return {
    assertOrgAdmin: mocks.assertOrgAdmin,
    assertAutomationActor: (actorId: string | null) => {
      if (!actorId) throw new AppError('Automation actor is required', ErrorCodes.UNAUTHORIZED, 401);
    }
  };
});

import type { TSitePageDocument } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  insertPublicApiSiteBlocksService,
  removePublicApiSiteBlockService,
  updatePublicApiSiteBlockService
} from '../blocks';
import { createPublicApiSitePageService, getPublicApiSitePageService, listPublicApiSitePagesService } from '../pages';
import { setPublicApiSiteThemeService } from '../theme';

const ORG_ID = 'org-1';
const ACTOR_ID = 'actor-1';
const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const OWN_COURSE_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_ORG_COURSE_ID = '33333333-3333-4333-8333-333333333333';

const headingProps = { title: 'Welcome' };

function sectionWith(blockId: string, type: string, props: object): TSitePageDocument['sections'][number] {
  return {
    id: `sec-${blockId}`,
    kind: 'section',
    style: { background: 'none', paddingY: { desktop: 'md' }, width: 'contained' },
    columns: [{ id: `col-${blockId}`, kind: 'column', blocks: [{ id: blockId, kind: 'block', type, props }] }]
  } as unknown as TSitePageDocument['sections'][number];
}

function storedDocument(): TSitePageDocument {
  return { version: 1, sections: [sectionWith('h1', 'heading', { title: 'Old', subtitle: 'Sub' })] };
}

function savedDocument(callIndex = 0): TSitePageDocument {
  return mocks.updateSitePageDraft.mock.calls[callIndex]![0].document;
}

let page: { id: string; draftVersion: number; draftDocument: TSitePageDocument };

describe('public API site services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    page = { id: PAGE_ID, draftVersion: 7, draftDocument: storedDocument() };
    mocks.assertOrgAdmin.mockResolvedValue(undefined);
    mocks.getSiteByOrgId.mockResolvedValue({ id: 'site-1', theme: { preset: 'quartz', overrides: {} } });
    mocks.requireSite.mockResolvedValue({ id: 'site-1' });
    mocks.requireSitePage.mockImplementation(async () => page);
    mocks.isSitePaidOrg.mockResolvedValue(true);
    mocks.assertAssetsBelongToOrg.mockResolvedValue(undefined);
    mocks.updateSitePageDraft.mockResolvedValue({ draftVersion: 8, updatedAt: 'now' });
    mocks.replaceSiteBlockItems.mockResolvedValue([]);
    mocks.listOrgCourseIdsAmong.mockImplementation(async (_orgId: string, ids: string[]) =>
      ids.filter((id) => id === OWN_COURSE_ID)
    );
    mocks.listSitePages.mockResolvedValue([]);
    mocks.getSitePageBySlug.mockResolvedValue(null);
    mocks.listSiteBlockItems.mockResolvedValue([]);
    mocks.updateSiteTheme.mockImplementation(async (_siteId: string, theme: object) => ({ theme }));
  });

  describe('authorization and setup', () => {
    it.each([
      ['list', () => listPublicApiSitePagesService(ORG_ID, ACTOR_ID)],
      ['get', () => getPublicApiSitePageService(ORG_ID, ACTOR_ID, PAGE_ID)],
      ['create', () => createPublicApiSitePageService(ORG_ID, ACTOR_ID, { title: 'About', slug: 'about' })],
      [
        'insert',
        () =>
          insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
            blocks: [{ type: 'heading', props: {} }],
            position: { kind: 'section' }
          })
      ],
      ['update', () => updatePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'h1', { props: { title: 'x' } })],
      ['remove', () => removePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'h1')],
      ['theme', () => setPublicApiSiteThemeService(ORG_ID, ACTOR_ID, { preset: 'quartz', overrides: {} })]
    ])('refuses a key creator who is not an org admin on %s', async (_name, call) => {
      mocks.assertOrgAdmin.mockRejectedValue(new AppError('not admin', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403));

      await expect(call()).rejects.toMatchObject({ statusCode: 403 });
      expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
      expect(mocks.createSitePage).not.toHaveBeenCalled();
      expect(mocks.updateSiteTheme).not.toHaveBeenCalled();
    });

    it('refuses a key without a creator before looking anything up', async () => {
      await expect(
        insertPublicApiSiteBlocksService(ORG_ID, null, PAGE_ID, {
          blocks: [{ type: 'heading', props: {} }],
          position: { kind: 'section' }
        })
      ).rejects.toMatchObject({ statusCode: 401 });
      expect(mocks.getSiteByOrgId).not.toHaveBeenCalled();
    });

    it('answers SITE_NOT_FOUND when the org has not set up Site Builder', async () => {
      mocks.getSiteByOrgId.mockResolvedValue(null);

      await expect(listPublicApiSitePagesService(ORG_ID, ACTOR_ID)).rejects.toMatchObject({
        code: ErrorCodes.SITE_NOT_FOUND,
        statusCode: 404
      });
      await expect(
        insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
          blocks: [{ type: 'heading', props: {} }],
          position: { kind: 'section' }
        })
      ).rejects.toMatchObject({ code: ErrorCodes.SITE_NOT_FOUND });
    });
  });

  describe('pages', () => {
    it('lists page summaries with the theme and no documents', async () => {
      mocks.listSitePages.mockResolvedValue([
        {
          id: PAGE_ID,
          siteId: 'site-1',
          kind: 'HOME',
          slug: '',
          title: 'Home',
          seo: {},
          showInNav: false,
          access: 'public',
          status: 'DRAFT',
          draftVersion: 3,
          position: 0,
          updatedByProfileId: null,
          createdAt: 'x',
          updatedAt: 'y',
          hasUnpublishedChanges: true
        }
      ]);

      const result = await listPublicApiSitePagesService(ORG_ID, ACTOR_ID);

      expect(result.theme).toEqual({ preset: 'quartz', overrides: {} });
      expect(result.pages).toEqual([
        {
          id: PAGE_ID,
          kind: 'HOME',
          slug: '',
          title: 'Home',
          status: 'DRAFT',
          showInNav: false,
          access: 'public',
          position: 0,
          draftVersion: 3,
          updatedAt: 'y'
        }
      ]);
    });

    it('returns the working copy under document', async () => {
      page = {
        ...page,
        ...{
          siteId: 'site-1',
          kind: 'CUSTOM',
          slug: 'about',
          title: 'About',
          seo: {},
          showInNav: true,
          access: 'public',
          status: 'DRAFT',
          position: 1,
          updatedAt: 'y'
        }
      } as typeof page;

      const result = await getPublicApiSitePageService(ORG_ID, ACTOR_ID, PAGE_ID);

      expect(result.document).toEqual(page.draftDocument);
      expect(result.blockItems).toEqual({});
      expect(result).not.toHaveProperty('draftDocument');
    });

    it('creates a blank public page for a paid org and refuses a basic one', async () => {
      mocks.createSitePage.mockResolvedValue({
        id: PAGE_ID,
        kind: 'CUSTOM',
        slug: 'about',
        title: 'About',
        seo: {},
        showInNav: false,
        access: 'public',
        status: 'DRAFT',
        draftVersion: 1,
        position: 5,
        draftDocument: { version: 1, sections: [] },
        updatedAt: 'y'
      });

      const created = await createPublicApiSitePageService(ORG_ID, ACTOR_ID, { title: 'About', slug: 'about' });

      expect(mocks.createSitePage.mock.calls[0]![0]).toMatchObject({ kind: 'CUSTOM', access: 'public', slug: 'about' });
      expect(created.document).toEqual({ version: 1, sections: [] });

      mocks.createSitePage.mockClear();
      mocks.isSitePaidOrg.mockResolvedValue(false);

      await expect(
        createPublicApiSitePageService(ORG_ID, ACTOR_ID, { title: 'About', slug: 'about' })
      ).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED, statusCode: 403 });
      expect(mocks.createSitePage).not.toHaveBeenCalled();
    });

    it('refuses a reserved slug and a taken slug', async () => {
      await expect(
        createPublicApiSitePageService(ORG_ID, ACTOR_ID, { title: 'Login', slug: 'login' })
      ).rejects.toMatchObject({ code: ErrorCodes.SITE_SLUG_RESERVED });

      mocks.getSitePageBySlug.mockResolvedValue({ id: 'other' });

      await expect(
        createPublicApiSitePageService(ORG_ID, ACTOR_ID, { title: 'About', slug: 'about' })
      ).rejects.toMatchObject({ code: ErrorCodes.SITE_SLUG_TAKEN });
      expect(mocks.createSitePage).not.toHaveBeenCalled();
    });
  });

  describe('insert_site_blocks', () => {
    it('adds each block as its own section at the index and saves against the version it read', async () => {
      const result = await insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
        blocks: [
          { type: 'heading', props: headingProps },
          { type: 'hero', props: { title: 'Hi', buttons: [{ label: 'Go', link: { kind: 'page', value: 'courses' } }] } }
        ],
        position: { kind: 'section', index: 0, width: 'full' }
      });

      const saved = savedDocument();

      expect(mocks.updateSitePageDraft.mock.calls[0]![0]).toMatchObject({
        siteId: 'site-1',
        pageId: PAGE_ID,
        expectedVersion: 7,
        updatedByProfileId: ACTOR_ID
      });
      expect(saved.sections).toHaveLength(3);
      expect(saved.sections.map((section) => section.columns[0]!.blocks[0]!.type)).toEqual([
        'heading',
        'hero',
        'heading'
      ]);
      expect(saved.sections[0]!.style.width).toBe('full');
      expect(result).toMatchObject({ pageId: PAGE_ID, draftVersion: 8 });
      expect(result.blockIds).toEqual([
        saved.sections[0]!.columns[0]!.blocks[0]!.id,
        saved.sections[1]!.columns[0]!.blocks[0]!.id
      ]);
      const heroButtons = (
        saved.sections[1]!.columns[0]!.blocks[0]!.props as { buttons: { id: string; label: string }[] }
      ).buttons;

      expect(heroButtons).toHaveLength(1);
      expect(heroButtons[0]!.id.length).toBeGreaterThan(5);
    });

    it('inserts into an existing column and 404s on a missing one', async () => {
      await insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
        blocks: [{ type: 'eyebrow', props: { text: 'New' } }],
        position: { kind: 'column', columnId: 'col-h1', index: 0 }
      });

      expect(savedDocument().sections[0]!.columns[0]!.blocks.map((block) => block.type)).toEqual([
        'eyebrow',
        'heading'
      ]);

      mocks.updateSitePageDraft.mockClear();

      await expect(
        insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
          blocks: [{ type: 'eyebrow', props: {} }],
          position: { kind: 'column', columnId: 'missing' }
        })
      ).rejects.toMatchObject({ code: ErrorCodes.SITE_BLOCK_NOT_FOUND, statusCode: 404 });
      expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
    });

    it('stores a picked course list through the block items of the new course grid', async () => {
      const result = await insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
        blocks: [{ type: 'course-grid', props: { query: { source: 'picked' } }, courseIds: [OWN_COURSE_ID] }],
        position: { kind: 'section' }
      });

      expect(mocks.replaceSiteBlockItems).toHaveBeenCalledWith(PAGE_ID, result.blockIds[0], [OWN_COURSE_ID]);
    });

    describe('malicious payloads', () => {
      it.each([
        [
          'a javascript: url link',
          { type: 'hero', props: { buttons: [{ label: 'x', link: { kind: 'url', value: 'javascript:alert(1)' } }] } }
        ],
        [
          'a data: url link',
          {
            type: 'cta-band',
            props: { buttons: [{ label: 'x', link: { kind: 'url', value: 'data:text/html,<script>1</script>' } }] }
          }
        ],
        [
          'a mixed-case script scheme',
          { type: 'hero', props: { buttons: [{ label: 'x', link: { kind: 'url', value: ' JaVaScRiPt:alert(1)' } }] } }
        ],
        [
          'a script scheme in a page link',
          { type: 'image', props: { link: { kind: 'page', value: 'javascript:alert(1)' } } }
        ],
        ['a javascript: image url', { type: 'image', props: { image: { url: 'javascript:alert(1)', alt: '' } } }],
        [
          'a protocol-relative image url',
          { type: 'image', props: { image: { url: '//evil.example/x.png', alt: '' } } }
        ],
        [
          'a non-https embed redirect',
          { type: 'form', props: { redirect: { kind: 'url', value: 'vbscript:msgbox(1)' } } }
        ]
      ])('rejects %s with SITE_DOCUMENT_INVALID and writes nothing', async (_name, block) => {
        await expect(
          insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
            blocks: [headingBlockInput(), block as never],
            position: { kind: 'section' }
          })
        ).rejects.toMatchObject({
          code: ErrorCodes.SITE_DOCUMENT_INVALID,
          statusCode: 422,
          field: expect.stringMatching(/^blocks\.1/)
        });

        expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
      });

      it('strips scripts, event handlers and script links from rich text before storing', async () => {
        await insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
          blocks: [
            {
              type: 'rich-text',
              props: {
                html: '<p onclick="x()">Hi</p><script>alert(1)</script><a href="javascript:alert(1)">go</a><img src=x onerror=alert(1)><iframe src="https://evil.example"></iframe>'
              }
            }
          ],
          position: { kind: 'section' }
        });

        const stored = JSON.stringify(savedDocument().sections[1]);

        expect(stored).toContain('Hi');
        expect(stored).not.toMatch(/script|javascript|onclick|onerror|iframe|<img/i);
      });

      it('strips markup other than strong, em and br from plain text props', async () => {
        await insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
          blocks: [{ type: 'heading', props: { title: 'Hello <script>alert(1)</script><strong>world</strong>' } }],
          position: { kind: 'section' }
        });

        expect(JSON.stringify(savedDocument().sections[1])).not.toContain('script');
        expect(JSON.stringify(savedDocument().sections[1])).toContain('<strong>world</strong>');
      });

      it('rejects a course id from another organization and writes nothing', async () => {
        await expect(
          insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
            blocks: [{ type: 'course-grid', props: {}, courseIds: [OWN_COURSE_ID, OTHER_ORG_COURSE_ID] }],
            position: { kind: 'section' }
          })
        ).rejects.toMatchObject({ code: ErrorCodes.SITE_COURSE_NOT_FOUND, statusCode: 422, field: 'courseIds' });

        expect(mocks.listOrgCourseIdsAmong).toHaveBeenCalledWith(ORG_ID, [OWN_COURSE_ID, OTHER_ORG_COURSE_ID]);
        expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
        expect(mocks.replaceSiteBlockItems).not.toHaveBeenCalled();
      });

      it('rejects picked courses on a block that cannot hold them', async () => {
        await expect(
          insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
            blocks: [{ type: 'heading', props: {}, courseIds: [OWN_COURSE_ID] }],
            position: { kind: 'section' }
          })
        ).rejects.toMatchObject({ code: ErrorCodes.SITE_DOCUMENT_INVALID, field: 'blocks.0.courseIds' });
      });

      it('rejects an unknown variant, a prop of the wrong type and an oversize page', async () => {
        for (const block of [
          { type: 'hero', variant: 'nope', props: {} },
          { type: 'heading', props: { level: 9 } },
          { type: 'rich-text', props: { html: 'x'.repeat(20_001) } }
        ]) {
          await expect(
            insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
              blocks: [block as never],
              position: { kind: 'section' }
            })
          ).rejects.toMatchObject({ code: ErrorCodes.SITE_DOCUMENT_INVALID });
        }

        expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
      });

      it('rejects an asset that belongs to another organization', async () => {
        mocks.assertAssetsBelongToOrg.mockRejectedValue(new AppError('asset', ErrorCodes.SITE_ASSET_NOT_FOUND, 422));

        await expect(
          insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
            blocks: [
              {
                type: 'image',
                props: { image: { url: 'https://cdn.example/x.png', assetId: OTHER_ORG_COURSE_ID, alt: '' } }
              }
            ],
            position: { kind: 'section' }
          })
        ).rejects.toMatchObject({ code: ErrorCodes.SITE_ASSET_NOT_FOUND });
        expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
      });
    });

    describe('plan gating', () => {
      it('refuses a paid block on a basic plan through the dashboard draft path', async () => {
        mocks.isSitePaidOrg.mockResolvedValue(false);

        await expect(
          insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
            blocks: [{ type: 'html', props: { html: '<p>x</p>' } }],
            position: { kind: 'section' }
          })
        ).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED, statusCode: 403 });
        expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
      });

      it('still lets a basic plan insert basic blocks', async () => {
        mocks.isSitePaidOrg.mockResolvedValue(false);

        await insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
          blocks: [{ type: 'heading', props: headingProps }],
          position: { kind: 'section' }
        });

        expect(mocks.updateSitePageDraft).toHaveBeenCalledTimes(1);
      });
    });

    describe('concurrent edits', () => {
      it('retries on the newer copy when another editor saved first', async () => {
        mocks.updateSitePageDraft
          .mockImplementationOnce(async () => {
            page = { ...page, draftVersion: 9 };

            return null;
          })
          .mockResolvedValueOnce({ draftVersion: 10, updatedAt: 'now' });

        const result = await insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
          blocks: [{ type: 'heading', props: headingProps }],
          position: { kind: 'section' }
        });

        expect(mocks.updateSitePageDraft.mock.calls.map((call) => call[0].expectedVersion)).toEqual([7, 9]);
        expect(result.draftVersion).toBe(10);
      });

      it('gives up with SITE_DRAFT_CONFLICT after three lost races', async () => {
        mocks.updateSitePageDraft.mockResolvedValue(null);

        await expect(
          insertPublicApiSiteBlocksService(ORG_ID, ACTOR_ID, PAGE_ID, {
            blocks: [{ type: 'heading', props: headingProps }],
            position: { kind: 'section' }
          })
        ).rejects.toMatchObject({ code: ErrorCodes.SITE_DRAFT_CONFLICT, statusCode: 409 });
        expect(mocks.updateSitePageDraft).toHaveBeenCalledTimes(3);
      });
    });
  });

  describe('update_site_block', () => {
    it('merges the props, removes a prop set to null and keeps the rest', async () => {
      await updatePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'h1', {
        props: { title: 'New', subtitle: null }
      });

      const props = savedDocument().sections[0]!.columns[0]!.blocks[0]!.props as Record<string, unknown>;

      expect(props.title).toBe('New');
      expect(props).not.toHaveProperty('subtitle');
      expect(props.level).toBe(2);
    });

    it('404s on a block that is not on the page', async () => {
      await expect(
        updatePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'missing', { props: { title: 'x' } })
      ).rejects.toMatchObject({ code: ErrorCodes.SITE_BLOCK_NOT_FOUND, statusCode: 404 });
      expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
    });

    it.each([
      ['a bad link scheme', 'hero', { buttons: [{ label: 'x', link: { kind: 'url', value: 'javascript:alert(1)' } }] }],
      ['a prop of the wrong type', 'heading', { level: 'big' }]
    ])('rejects %s in the merged block', async (_name, type, props) => {
      page = { ...page, draftDocument: { version: 1, sections: [sectionWith('b1', type, {})] } };

      await expect(updatePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'b1', { props })).rejects.toMatchObject({
        code: ErrorCodes.SITE_DOCUMENT_INVALID,
        statusCode: 422
      });
      expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
    });

    it('rejects a cross-organization course id and replaces the picks of an own one', async () => {
      page = { ...page, draftDocument: { version: 1, sections: [sectionWith('g1', 'course-grid', {})] } };

      await expect(
        updatePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'g1', { courseIds: [OTHER_ORG_COURSE_ID] })
      ).rejects.toMatchObject({ code: ErrorCodes.SITE_COURSE_NOT_FOUND });
      expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();

      await updatePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'g1', { courseIds: [OWN_COURSE_ID] });

      expect(mocks.replaceSiteBlockItems).toHaveBeenCalledWith(PAGE_ID, 'g1', [OWN_COURSE_ID]);
    });

    it('lets a basic plan keep editing a paid block already on the page', async () => {
      page = { ...page, draftDocument: { version: 1, sections: [sectionWith('f1', 'form', {})] } };
      mocks.isSitePaidOrg.mockResolvedValue(false);

      await updatePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'f1', { props: { title: 'Contact' } });

      expect(mocks.updateSitePageDraft).toHaveBeenCalledTimes(1);
    });
  });

  describe('remove_site_block', () => {
    it('removes the block and its emptied section, and drops its picks', async () => {
      await removePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'h1');

      expect(savedDocument().sections).toEqual([]);
      expect(mocks.deleteSiteBlockItemsExcept).toHaveBeenCalledWith(PAGE_ID, [], expect.anything());
    });

    it('404s on a block that is not on the page', async () => {
      await expect(removePublicApiSiteBlockService(ORG_ID, ACTOR_ID, PAGE_ID, 'missing')).rejects.toMatchObject({
        code: ErrorCodes.SITE_BLOCK_NOT_FOUND,
        statusCode: 404
      });
      expect(mocks.updateSitePageDraft).not.toHaveBeenCalled();
    });
  });

  describe('set_site_theme', () => {
    it('saves a free preset on a basic plan', async () => {
      mocks.isSitePaidOrg.mockResolvedValue(false);

      const result = await setPublicApiSiteThemeService(ORG_ID, ACTOR_ID, { preset: 'quartz', overrides: {} });

      expect(result).toEqual({ theme: { preset: 'quartz', overrides: {} } });
    });

    it.each([
      ['a non-free preset', { preset: 'bold', overrides: {} }],
      ['token overrides', { preset: 'quartz', overrides: { '--landing-accent': '#ff0000' } }]
    ])('refuses %s on a basic plan', async (_name, theme) => {
      mocks.isSitePaidOrg.mockResolvedValue(false);

      await expect(setPublicApiSiteThemeService(ORG_ID, ACTOR_ID, theme as never)).rejects.toMatchObject({
        code: ErrorCodes.UPGRADE_REQUIRED,
        statusCode: 403
      });
      expect(mocks.updateSiteTheme).not.toHaveBeenCalled();
    });

    it('saves a custom theme for a paid plan', async () => {
      const theme = {
        preset: 'custom' as const,
        base: 'bold' as const,
        overrides: { '--landing-accent': '#ff0000' as const }
      };

      expect(await setPublicApiSiteThemeService(ORG_ID, ACTOR_ID, theme)).toEqual({ theme });
    });
  });
});

function headingBlockInput() {
  return { type: 'heading' as const, props: headingProps };
}
