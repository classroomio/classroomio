import {
  ZPublicApiCreateKbPage,
  ZPublicApiCreateLessonFromKbPage,
  ZPublicApiKbPageParam,
  ZPublicApiKbPagesQuery,
  ZPublicApiUpdateKbPage,
  ZPublicApiUpdateKbPageOwner,
  ZPublicApiVerifyKbPage
} from '@cio/utils/validation/public-api';
import {
  createPublicApiKbPageService,
  deletePublicApiKbPageService,
  detachPublicApiKbPageService,
  confirmPublicApiKbPageLessonsService,
  createPublicApiLessonFromKbPageService,
  listPublicApiKbPageLessonsService,
  getPublicApiKbPageService,
  listPublicApiKbPagesService,
  publishPublicApiKbPageService,
  removePublicApiKbPageVerificationService,
  restorePublicApiKbPageService,
  unpublishPublicApiKbPageService,
  updatePublicApiKbPageOwnerService,
  updatePublicApiKbPageService,
  verifyPublicApiKbPageService
} from '@api/services/v1/kb';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { requirePublicApiScopes } from '@api/middlewares/public-api-scopes';
import { getChangeAttribution } from '@api/utils/change-attribution';
import { mcpRateLimitResponse } from '../courses/docs';
import {
  KB_MEMBER_RULE,
  KB_PAGES_TAG,
  KB_PAGE_TEAM_WRITE_RULE,
  KB_PAGE_WRITE_RULE,
  KB_TEAM_RULE,
  KbDeletedPageResponse,
  KbPageDetachResponse,
  KbPageLessonsResponse,
  KB_CITATIONS_TAG,
  LessonFromKbPageResponse,
  KbPageDetailResponse,
  KbPageListResponse,
  kbForbiddenResponses,
  kbPageNotFoundResponse
} from './docs';

const notPublishable = { description: 'The page is private; only pages in a space can be published or verified' };

export const v1KbPagesRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `List Knowledge Base pages, most recently updated first; ${KB_MEMBER_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse(
          "The key creator's own pages and the space pages they can read, without blocks",
          KbPageListResponse
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.list,
        429: mcpRateLimitResponse
      }
    }),
    validator('query', ZPublicApiKbPagesQuery),
    async (c) => {
      try {
        const result = await listPublicApiKbPagesService(c.get('orgId')!, c.get('actorId'), c.req.valid('query'));

        return c.json({ success: true, data: result.items, pagination: result.pagination }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list pages');
      }
    }
  )
  .post(
    '/',
    describeRoute({
      description: `Create a draft Knowledge Base page, private when a student creates it; ${KB_MEMBER_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        201: jsonResponse('Page created as a draft, with its blocks', KbPageDetailResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: {
          description:
            'Missing the kb:write scope, the key creator is not an org member, a student names a space, or the plan page limit is reached (KB_PAGES_LIMIT_REACHED)'
        },
        404: {
          description: 'The space or parent page is not in this organization, or the key creator cannot edit the parent'
        },
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiCreateKbPage),
    async (c) => {
      try {
        const page = await createPublicApiKbPageService(c.get('orgId')!, c.get('actorId'), c.req.valid('json'));

        return c.json({ success: true, data: page }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create page');
      }
    }
  )
  .get(
    '/:pageId',
    describeRoute({
      description: `Get a Knowledge Base page with its blocks, help center views and reader feedback counts; ${KB_MEMBER_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Page returned', KbPageDetailResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.read,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const page = await getPublicApiKbPageService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get page');
      }
    }
  )
  .patch(
    '/:pageId',
    describeRoute({
      description: `Change a page's title, icon, body, space or parent; ${KB_PAGE_WRITE_RULE}, and only admins and tutors move pages between spaces.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Page updated', KbPageDetailResponse),
        400: {
          description:
            'Invalid body, a private parent for a page in a space (or the reverse), or a move under its own subpage'
        },
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageWrite,
        404: kbPageNotFoundResponse,
        409: {
          description:
            'Page has non-text blocks (KB_PAGE_HAS_RICH_BLOCKS), a block changed meanwhile, or it syncs from a source (KB_PAGE_SYNCED)'
        },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    validator('json', ZPublicApiUpdateKbPage),
    async (c) => {
      try {
        const page = await updatePublicApiKbPageService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update page');
      }
    }
  )
  .delete(
    '/:pageId',
    describeRoute({
      description: `Move a page to the trash, from where its owner can restore it; ${KB_PAGE_WRITE_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Page moved to the trash', KbDeletedPageResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageWrite,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const result = await deletePublicApiKbPageService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to delete page');
      }
    }
  )
  .post(
    '/:pageId/restore',
    describeRoute({
      description: 'Bring a page back from the trash; the key creator must own the page.',
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Page restored', KbPageDetailResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageWrite,
        404: { description: 'The page does not exist in this organization or the key creator does not own it' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const page = await restorePublicApiKbPageService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to restore page');
      }
    }
  )
  .post(
    '/:pageId/publish',
    describeRoute({
      description: `Publish a page so its space readers see it; ${KB_PAGE_TEAM_WRITE_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Page published', KbPageDetailResponse),
        400: notPublishable,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageTeamWrite,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const page = await publishPublicApiKbPageService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to publish page');
      }
    }
  )
  .post(
    '/:pageId/unpublish',
    describeRoute({
      description: `Move a published page back to draft so only the team can read it; ${KB_PAGE_TEAM_WRITE_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Page moved back to draft', KbPageDetailResponse),
        400: notPublishable,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageTeamWrite,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const page = await unpublishPublicApiKbPageService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to unpublish page');
      }
    }
  )
  .put(
    '/:pageId/verification',
    describeRoute({
      description: `Mark a page as verified for 30, 90 or 180 days, as the key creator; ${KB_PAGE_TEAM_WRITE_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Page verified', KbPageDetailResponse),
        400: notPublishable,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageTeamWrite,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    validator('json', ZPublicApiVerifyKbPage),
    async (c) => {
      try {
        const page = await verifyPublicApiKbPageService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to verify page');
      }
    }
  )
  .delete(
    '/:pageId/verification',
    describeRoute({
      description: `Remove a page's verification; ${KB_PAGE_TEAM_WRITE_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Verification removed', KbPageDetailResponse),
        400: notPublishable,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageTeamWrite,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const page = await removePublicApiKbPageVerificationService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to remove page verification');
      }
    }
  )
  .put(
    '/:pageId/owner',
    describeRoute({
      description: `Hand a page in a space to another admin or tutor; ${KB_PAGE_TEAM_WRITE_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Owner changed', KbPageDetailResponse),
        400: {
          description: 'Invalid body, a private page, or the new owner is not an admin or tutor of the organization'
        },
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageTeamWrite,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    validator('json', ZPublicApiUpdateKbPageOwner),
    async (c) => {
      try {
        const page = await updatePublicApiKbPageOwnerService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to change page owner');
      }
    }
  )
  .delete(
    '/:pageId/source',
    describeRoute({
      description: `Stop syncing a page from Notion or Confluence so it can be edited here; ${KB_PAGE_WRITE_RULE}.`,
      tags: [KB_PAGES_TAG],
      responses: {
        200: jsonResponse('Page detached from its source', KbPageDetachResponse),
        400: { description: 'The page does not sync from a source (KB_PAGE_NOT_SYNCED)' },
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.pageWrite,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const result = await detachPublicApiKbPageService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to detach page');
      }
    }
  )
  .get(
    '/:pageId/lessons',
    describeRoute({
      description: `List the lessons written from a page and whether the page changed since; ${KB_TEAM_RULE}.`,
      tags: [KB_CITATIONS_TAG],
      responses: {
        200: jsonResponse('Lessons in courses the key creator teaches, plus counts of the rest', KbPageLessonsResponse),
        400: { description: 'Lesson notes and templates are not cited' },
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.teamRead,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const lessons = await listPublicApiKbPageLessonsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: lessons }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list lessons that cite the page');
      }
    }
  )
  .post(
    '/:pageId/lessons',
    describeRoute({
      description: `Draft a lesson from a copy of the page and cite it; ${KB_TEAM_RULE} who teaches the course. Also needs course:write.`,
      tags: [KB_CITATIONS_TAG],
      responses: {
        201: jsonResponse('Lesson created', LessonFromKbPageResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: { description: 'Missing kb:write or course:write, or the key creator is not an org admin or tutor' },
        404: { description: 'Page, course or section not found, or the key creator does not teach the course' },
        429: mcpRateLimitResponse
      }
    }),
    requirePublicApiScopes(['course:write']),
    validator('param', ZPublicApiKbPageParam),
    validator('json', ZPublicApiCreateLessonFromKbPage),
    async (c) => {
      try {
        const lesson = await createPublicApiLessonFromKbPageService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json'),
          getChangeAttribution(c)
        );

        return c.json({ success: true, data: lesson }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create a lesson from the page');
      }
    }
  )
  .post(
    '/:pageId/lessons/confirm',
    describeRoute({
      description: `Mark outdated lessons in courses the key creator teaches as still right after a page change; ${KB_TEAM_RULE}.`,
      tags: [KB_CITATIONS_TAG],
      responses: {
        200: jsonResponse('Lessons after the change', KbPageLessonsResponse),
        400: { description: 'Lesson notes and templates are not cited' },
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.teamWrite,
        404: kbPageNotFoundResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbPageParam),
    async (c) => {
      try {
        const lessons = await confirmPublicApiKbPageLessonsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: lessons }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to mark lessons as still right');
      }
    }
  );
