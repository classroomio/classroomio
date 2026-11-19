import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireSite: vi.fn(),
  isSitePaidOrg: vi.fn(),
  assertAssetsBelongToOrg: vi.fn(),
  getSitePost: vi.fn(),
  getSitePostBySlug: vi.fn(),
  getSitePageBySlug: vi.fn(),
  createSitePost: vi.fn(),
  updateSitePost: vi.fn(),
  setSitePostStatus: vi.fn(),
  replaceSitePostTags: vi.fn(),
  listSitePostSlugsLike: vi.fn(),
  listOrgTagIdsAmong: vi.fn(),
  listOrgAuthorProfileIdsAmong: vi.fn(),
  upsertSiteRedirect: vi.fn(),
  repointSiteRedirects: vi.fn(),
  deleteSiteRedirectByFromPath: vi.fn(),
  listSitePosts: vi.fn(),
  countSitePostsByStatus: vi.fn(),
  listSitePostSlugs: vi.fn(),
  listSitePages: vi.fn(),
  updateSiteChrome: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: (callback: (tx: object) => unknown) => callback({}) } }));
vi.mock('@cio/db/queries/site', () => ({
  getSitePost: mocks.getSitePost,
  getSitePostBySlug: mocks.getSitePostBySlug,
  getSitePageBySlug: mocks.getSitePageBySlug,
  createSitePost: mocks.createSitePost,
  updateSitePost: mocks.updateSitePost,
  setSitePostStatus: mocks.setSitePostStatus,
  replaceSitePostTags: mocks.replaceSitePostTags,
  listSitePostSlugsLike: mocks.listSitePostSlugsLike,
  listOrgTagIdsAmong: mocks.listOrgTagIdsAmong,
  listOrgAuthorProfileIdsAmong: mocks.listOrgAuthorProfileIdsAmong,
  upsertSiteRedirect: mocks.upsertSiteRedirect,
  repointSiteRedirects: mocks.repointSiteRedirects,
  deleteSiteRedirectByFromPath: mocks.deleteSiteRedirectByFromPath,
  listSitePosts: mocks.listSitePosts,
  countSitePostsByStatus: mocks.countSitePostsByStatus,
  listSitePostSlugs: mocks.listSitePostSlugs,
  listSitePages: mocks.listSitePages,
  updateSiteChrome: mocks.updateSiteChrome,
  deleteSitePost: vi.fn()
}));
vi.mock('../context', async () => {
  const { AppError, ErrorCodes } = await import('@api/utils/errors');

  return {
    requireSite: mocks.requireSite,
    isSitePaidOrg: mocks.isSitePaidOrg,
    assertAssetsBelongToOrg: mocks.assertAssetsBelongToOrg,
    assertSitePaid: (isPaid: boolean, message: string) => {
      if (!isPaid) throw new AppError(message, ErrorCodes.UPGRADE_REQUIRED, 403);
    }
  };
});

import { ErrorCodes } from '@api/utils/errors';
import {
  createSitePostService,
  publishSitePostService,
  unpublishSitePostService,
  updateSitePostService,
  updateSitePostsSettingsService
} from '../posts';

const SITE = { id: 'site-1', draftChrome: {} };
const POST_ID = '11111111-1111-4111-8111-111111111111';
const TAG_ID = '22222222-2222-4222-8222-222222222222';
const AUTHOR_ID = '33333333-3333-4333-8333-333333333333';

const storedPost = (overrides: Record<string, unknown> = {}) => ({
  id: POST_ID,
  siteId: 'site-1',
  slug: 'first-post',
  title: 'First post',
  excerpt: null,
  coverImage: null,
  body: '<p>Hello world</p>',
  seo: {},
  status: 'draft',
  publishAt: null,
  authorProfileId: null,
  authorName: null,
  tags: [],
  wordCount: 2,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...overrides
});

const content = (overrides: Record<string, unknown> = {}) => ({
  title: 'First post',
  slug: 'first-post',
  excerpt: '',
  cover: null,
  body: '<p>Hello</p>',
  seo: {},
  tagIds: [],
  authorProfileId: null,
  ...overrides
});

describe('site post services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireSite.mockResolvedValue(SITE);
    mocks.isSitePaidOrg.mockResolvedValue(true);
    mocks.assertAssetsBelongToOrg.mockResolvedValue(undefined);
    mocks.getSitePostBySlug.mockResolvedValue(null);
    mocks.getSitePageBySlug.mockResolvedValue(null);
    mocks.listSitePostSlugsLike.mockResolvedValue([]);
    mocks.listOrgTagIdsAmong.mockResolvedValue([]);
    mocks.listOrgAuthorProfileIdsAmong.mockResolvedValue([]);
    mocks.createSitePost.mockResolvedValue({ id: POST_ID });
    mocks.getSitePost.mockResolvedValue(storedPost());
  });

  describe('create', () => {
    it('refuses a free plan', async () => {
      mocks.isSitePaidOrg.mockResolvedValue(false);

      await expect(createSitePostService('org-1', 'user-1', content())).rejects.toMatchObject({
        code: ErrorCodes.UPGRADE_REQUIRED,
        statusCode: 403
      });
    });

    it('derives a free slug from the title and makes the caller the author', async () => {
      mocks.listSitePostSlugsLike.mockResolvedValue(['digital-marketing-pay']);
      mocks.listOrgAuthorProfileIdsAmong.mockResolvedValue(['user-1']);

      await createSitePostService('org-1', 'user-1', content({ title: 'Digital marketing pay', slug: undefined }));

      expect(mocks.createSitePost).toHaveBeenCalledWith(
        expect.objectContaining({
          siteId: 'site-1',
          slug: 'digital-marketing-pay-2',
          status: 'draft',
          publishAt: null,
          authorProfileId: 'user-1',
          excerpt: null
        }),
        expect.anything()
      );
    });

    it('answers SITE_SLUG_TAKEN when an explicit slug is used by another post', async () => {
      mocks.getSitePostBySlug.mockResolvedValue({ id: 'other' });

      await expect(createSitePostService('org-1', 'user-1', content())).rejects.toMatchObject({
        code: ErrorCodes.SITE_SLUG_TAKEN,
        statusCode: 409
      });
      expect(mocks.createSitePost).not.toHaveBeenCalled();
    });

    it('answers SITE_SLUG_TAKEN when a page owns /blog/<slug>', async () => {
      mocks.getSitePageBySlug.mockResolvedValue({ id: 'page-1' });

      await expect(createSitePostService('org-1', 'user-1', content())).rejects.toMatchObject({
        code: ErrorCodes.SITE_SLUG_TAKEN
      });
      expect(mocks.getSitePageBySlug).toHaveBeenCalledWith('site-1', 'blog/first-post');
    });

    it('rejects tags and authors from another org', async () => {
      await expect(
        createSitePostService('org-1', 'user-1', content({ tagIds: [TAG_ID], authorProfileId: AUTHOR_ID }))
      ).rejects.toMatchObject({ code: ErrorCodes.SITE_TAG_NOT_FOUND, statusCode: 422 });

      mocks.listOrgTagIdsAmong.mockResolvedValue([TAG_ID]);

      await expect(
        createSitePostService('org-1', 'user-1', content({ tagIds: [TAG_ID], authorProfileId: AUTHOR_ID }))
      ).rejects.toMatchObject({ code: ErrorCodes.SITE_AUTHOR_NOT_FOUND, statusCode: 422 });
    });

    it('checks the cover asset belongs to the org and sanitises the body before storing it', async () => {
      const cover = { url: 'https://cdn.example.com/a.png', assetId: '44444444-4444-4444-8444-444444444444', alt: '' };
      mocks.listOrgAuthorProfileIdsAmong.mockResolvedValue(['user-1']);

      await createSitePostService(
        'org-1',
        'user-1',
        content({ cover, body: '<p>Hi</p><script>alert(1)</script><img src="javascript:alert(1)">' })
      );

      expect(mocks.assertAssetsBelongToOrg).toHaveBeenCalledWith('org-1', expect.objectContaining({ cover }));
      expect(mocks.createSitePost).toHaveBeenCalledWith(
        expect.objectContaining({ body: '<p>Hi</p>', coverImage: cover }),
        expect.anything()
      );
    });
  });

  describe('update', () => {
    it('adds a redirect from the old URL when a live post changes its slug', async () => {
      mocks.getSitePost.mockResolvedValue(storedPost({ status: 'published', publishAt: '2026-11-02T00:00:00.000Z' }));

      await updateSitePostService('org-1', POST_ID, content({ slug: 'renamed-post' }));

      expect(mocks.repointSiteRedirects).toHaveBeenCalledWith(
        'site-1',
        '/blog/first-post',
        '/blog/renamed-post',
        expect.anything()
      );
      expect(mocks.upsertSiteRedirect).toHaveBeenCalledWith(
        'site-1',
        { fromPath: '/blog/first-post', toPath: '/blog/renamed-post', permanent: true },
        expect.anything()
      );
    });

    it('adds no redirect for a draft or when the slug is unchanged', async () => {
      await updateSitePostService('org-1', POST_ID, content({ slug: 'renamed-post' }));

      mocks.getSitePost.mockResolvedValue(storedPost({ status: 'published', publishAt: '2026-11-02T00:00:00.000Z' }));
      await updateSitePostService('org-1', POST_ID, content());

      expect(mocks.upsertSiteRedirect).not.toHaveBeenCalled();
    });

    it('answers SITE_POST_NOT_FOUND for a post of another site', async () => {
      mocks.getSitePost.mockResolvedValue(null);

      await expect(updateSitePostService('org-1', POST_ID, content())).rejects.toMatchObject({
        code: ErrorCodes.SITE_POST_NOT_FOUND,
        statusCode: 404
      });
    });
  });

  describe('publish', () => {
    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2026-11-20T10:00:00.000Z') });
    });

    it('publishes now when no time is given', async () => {
      await publishSitePostService('org-1', POST_ID, {});

      expect(mocks.setSitePostStatus).toHaveBeenCalledWith('site-1', POST_ID, {
        status: 'published',
        publishAt: '2026-11-20T10:00:00.000Z'
      });
      vi.useRealTimers();
    });

    it('schedules a future time and publishes a past one', async () => {
      await publishSitePostService('org-1', POST_ID, { publishAt: '2026-11-21T09:00:00.000Z' });
      await publishSitePostService('org-1', POST_ID, { publishAt: '2026-11-19T09:00:00.000Z' });

      expect(mocks.setSitePostStatus).toHaveBeenNthCalledWith(1, 'site-1', POST_ID, {
        status: 'scheduled',
        publishAt: '2026-11-21T09:00:00.000Z'
      });
      expect(mocks.setSitePostStatus).toHaveBeenNthCalledWith(2, 'site-1', POST_ID, {
        status: 'published',
        publishAt: '2026-11-19T09:00:00.000Z'
      });
      vi.useRealTimers();
    });

    it('keeps the original date when a live post is published again', async () => {
      mocks.getSitePost.mockResolvedValue(storedPost({ status: 'published', publishAt: '2026-11-02T00:00:00.000Z' }));

      await publishSitePostService('org-1', POST_ID, {});

      expect(mocks.setSitePostStatus).toHaveBeenCalledWith('site-1', POST_ID, {
        status: 'published',
        publishAt: '2026-11-02T00:00:00.000Z'
      });
      vi.useRealTimers();
    });

    it('refuses an empty body and a free plan', async () => {
      mocks.getSitePost.mockResolvedValue(storedPost({ body: '<p> </p>' }));

      await expect(publishSitePostService('org-1', POST_ID, {})).rejects.toMatchObject({
        code: ErrorCodes.SITE_POST_NOT_PUBLISHABLE,
        statusCode: 422
      });

      mocks.isSitePaidOrg.mockResolvedValue(false);

      await expect(publishSitePostService('org-1', POST_ID, {})).rejects.toMatchObject({
        code: ErrorCodes.UPGRADE_REQUIRED
      });
      vi.useRealTimers();
    });

    it('unpublish returns the post to draft and clears its date', async () => {
      await unpublishSitePostService('org-1', POST_ID);

      expect(mocks.setSitePostStatus).toHaveBeenCalledWith('site-1', POST_ID, { status: 'draft', publishAt: null });
      vi.useRealTimers();
    });
  });

  describe('posts settings', () => {
    it('stores the home path in the draft chrome', async () => {
      mocks.listSitePostSlugs.mockResolvedValue(['first-post']);
      mocks.listSitePages.mockResolvedValue([{ slug: 'about' }]);

      await expect(updateSitePostsSettingsService('org-1', { homePath: 'guides' })).resolves.toEqual({
        homePath: 'guides'
      });
      expect(mocks.updateSiteChrome).toHaveBeenCalledWith('site-1', { posts: { homePath: 'guides' } });
    });

    it('refuses a home path that would put a post on a page URL', async () => {
      mocks.listSitePostSlugs.mockResolvedValue(['first-post']);
      mocks.listSitePages.mockResolvedValue([{ slug: 'guides/first-post' }]);

      await expect(updateSitePostsSettingsService('org-1', { homePath: 'guides' })).rejects.toMatchObject({
        code: ErrorCodes.SITE_SLUG_TAKEN
      });
      expect(mocks.updateSiteChrome).not.toHaveBeenCalled();
    });
  });
});
