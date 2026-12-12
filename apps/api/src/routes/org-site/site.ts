import { zValidator } from '@hono/zod-validator';
import {
  ZPublicSiteCourseEnrollmentQuery,
  ZPublicSiteCourseQuery,
  ZPublicSitePageQuery,
  ZPublicSitePostQuery,
  ZPublicSiteSitemapQuery,
  ZSitePostPreviewQuery,
  ZSitePreviewQuery
} from '@cio/utils/validation/site';
import { getPublicSiteCourseEnrollmentService, getPublicSiteCourseService } from '@api/services/site/public-course';
import {
  getPublishedSitePageService,
  getPublishedSitePostService,
  getPublishedSiteSitemapService,
  getSitePostPreviewService,
  getSitePreviewService
} from '@api/services/site/public';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

const PRIVATE_CACHE_CONTROL = 'private, no-store';
const PUBLIC_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=600';

/**
 * Anonymous reads for the `apps/sites` renderer. Responses are private until the handler knows the page is public,
 * so an error or a learners-only page is never stored by a shared cache.
 */
export const publicSiteRouter = new Hono()
  .get('/page', zValidator('query', ZPublicSitePageQuery), async (c) => {
    c.header('Cache-Control', PRIVATE_CACHE_CONTROL);

    try {
      const query = c.req.valid('query');
      const payload = await getPublishedSitePageService(query, { orgRoles: c.get('orgRoles') ?? {} });

      if (payload.page?.access !== 'learners') c.header('Cache-Control', PUBLIC_CACHE_CONTROL);

      return c.json({ success: true as const, data: payload });
    } catch (error) {
      return handleError(c, error, 'Failed to load site page');
    }
  })
  .get('/post', zValidator('query', ZPublicSitePostQuery), async (c) => {
    c.header('Cache-Control', PRIVATE_CACHE_CONTROL);

    try {
      const payload = await getPublishedSitePostService(c.req.valid('query'));

      c.header('Cache-Control', PUBLIC_CACHE_CONTROL);

      return c.json({ success: true as const, data: payload });
    } catch (error) {
      return handleError(c, error, 'Failed to load post');
    }
  })
  .get('/post-preview', zValidator('query', ZSitePostPreviewQuery), async (c) => {
    c.header('Cache-Control', PRIVATE_CACHE_CONTROL);
    c.header('X-Robots-Tag', 'noindex');
    c.header('Referrer-Policy', 'no-referrer');

    try {
      const { postId, token } = c.req.valid('query');
      const payload = await getSitePostPreviewService(postId, token);

      return c.json({ success: true as const, data: payload });
    } catch (error) {
      return handleError(c, error, 'Failed to load preview');
    }
  })
  .get('/sitemap', zValidator('query', ZPublicSiteSitemapQuery), async (c) => {
    try {
      const query = c.req.valid('query');
      const sitemap = await getPublishedSiteSitemapService(query);

      c.header('Cache-Control', PUBLIC_CACHE_CONTROL);

      return c.json({ success: true as const, data: sitemap });
    } catch (error) {
      return handleError(c, error, 'Failed to load sitemap');
    }
  })
  .get('/course', zValidator('query', ZPublicSiteCourseQuery), async (c) => {
    c.header('Cache-Control', PRIVATE_CACHE_CONTROL);

    try {
      const query = c.req.valid('query');
      const payload = await getPublicSiteCourseService(query);

      if (payload.course) c.header('Cache-Control', PUBLIC_CACHE_CONTROL);

      return c.json({ success: true as const, data: payload });
    } catch (error) {
      return handleError(c, error, 'Failed to load course');
    }
  })
  .get('/course-enrollment', zValidator('query', ZPublicSiteCourseEnrollmentQuery), async (c) => {
    c.header('Cache-Control', PRIVATE_CACHE_CONTROL);

    try {
      const query = c.req.valid('query');
      const enrollment = await getPublicSiteCourseEnrollmentService(query, c.get('user')?.id ?? null);

      return c.json({ success: true as const, data: enrollment });
    } catch (error) {
      return handleError(c, error, 'Failed to load course enrollment');
    }
  })
  .get('/preview', zValidator('query', ZSitePreviewQuery), async (c) => {
    c.header('Cache-Control', PRIVATE_CACHE_CONTROL);
    c.header('X-Robots-Tag', 'noindex');
    c.header('Referrer-Policy', 'no-referrer');

    try {
      const { pageId, token } = c.req.valid('query');
      const payload = await getSitePreviewService(pageId, token);

      return c.json({ success: true as const, data: payload });
    } catch (error) {
      return handleError(c, error, 'Failed to load preview');
    }
  });
