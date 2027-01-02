import {
  ZAiKbPageCommentReview,
  ZCreateKbPage,
  ZCreateKbPageCommentReply,
  ZCreateKbPageCommentThread,
  ZCreateKbPageFromTemplate,
  ZCreateKbPageFromBuiltInTemplate,
  ZConvertKbPageToCourse,
  ZListKbPagesQuery,
  ZKbPageCommentIdParam,
  ZKbPageCommentThreadIdParam,
  ZKbPageIdParam,
  ZKbPageTagAssignment,
  ZKbPageVersionHistoryQuery,
  ZKbPageVersionIdParam,
  ZReplaceKbPageShares,
  ZUpdateKbPage,
  ZUpdateKbPageComment,
  ZUpdateKbPageCommentThread,
  ZUpdateKbPageVisibility,
  ZKbSiteSettings,
  ZCreateKbSpace,
  ZKbSpaceIdParam,
  ZReorderKbSpaces,
  ZUpdateKbPageOwner,
  ZUpdateKbSpace,
  ZVerifyKbPage,
  ZDuplicateKbPage,
  ZCreateLessonFromKbPage,
  ZKbAsk
} from '@cio/utils/validation/kb';
import { askKbService } from '@api/services/kb/ask';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { isKbAiEnabled } from '@api/utils/kb-ai';
import { kbAiEnabledMiddleware } from '@api/middlewares/kb-ai';
import { endpointKeyGenerator } from '@api/utils/redis/key-generators';
import {
  createKbSpaceService,
  listKbSpacesService,
  reorderKbSpacesService,
  updateKbSpaceService
} from '@api/services/kb/spaces';
import { getKbSiteSettingsService, updateKbSiteSettingsService } from '@api/services/kb/site';
import { ensureKbWelcomePage } from '@api/services/kb/welcome';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { importKbPageService } from '@api/services/kb/import';
import {
  assertKbPageCommentStreamAccess,
  createKbPageCommentReplyService,
  createKbPageCommentThreadService,
  deleteKbPageCommentService,
  listKbPageCommentThreadsService,
  listKbMentionMembersService,
  updateKbPageCommentService,
  updateKbPageCommentThreadService
} from '@api/services/kb/comments';
import {
  createKbPageService,
  convertKbPageToTemplateService,
  createKbPageFromTemplateService,
  createKbPageFromBuiltInTemplateService,
  deleteKbPageService,
  duplicateKbPageService,
  favoriteKbPageService,
  getKbPageMarkdownService,
  getKbPageService,
  getKbPageVersionHistoryService,
  getOrganizationKbPageUsageService,
  listKbPageSharesService,
  listKbPagesSidebarService,
  listKbPageTemplatesService,
  listKbPagesService,
  listTrashedKbPagesService,
  permanentDeleteKbPageService,
  replaceKbPageSharesService,
  restoreKbPageService,
  restoreKbPageVersionService,
  unsetKbPageTemplateService,
  unfavoriteKbPageService,
  updateKbPageService,
  updateKbPageVisibilityService,
  publishKbPageService,
  unpublishKbPageService,
  updateKbPageOwnerService,
  verifyKbPageService,
  removeKbPageVerificationService,
  listKbPagesNeedingReviewService
} from '@api/services/kb/kb';
import { createAiKbPageCommentReviewService } from '@api/services/kb/ai-comments';
import {
  confirmKbPageLessonsService,
  createLessonFromKbPageService,
  listKbPageLessonsService
} from '@api/services/kb/citations';
import { convertKbPageToCourseService, getKbPageCourseOutlineSourceService } from '@api/services/kb/convert-course';
import { getKbPageTagsService, replaceKbPageTagsService } from '@api/services/kb/tags';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { orgMemberMiddleware } from '@api/middlewares/org-member';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';
import { streamSSE } from 'hono/streaming';
import { subscribeKbPageCommentEvents } from '@cio/core/utils/redis/kb-page-comments-pubsub';
import { kbPageBlockRouter } from './kb-page-block';
import { kbSourceRouter } from './kb-source';

const kbAskRateLimiter = createRateLimiter({
  maxRequests: 20,
  keyGenerator: endpointKeyGenerator('kb-ask'),
  scope: 'route'
});

export const kbRouter = new Hono()
  .route('/sources', kbSourceRouter)
  .get('/ask', authMiddleware, orgMemberMiddleware, (c) =>
    c.json({ success: true as const, data: { enabled: isKbAiEnabled() } })
  )
  .post(
    '/ask',
    authMiddleware,
    orgMemberMiddleware,
    kbAiEnabledMiddleware,
    kbAskRateLimiter,
    zValidator('json', ZKbAsk),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { question } = c.req.valid('json');
        const data = await askKbService(c.get('orgId')!, user.id, c.get('userRole')!, question);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to answer the question');
      }
    }
  )
  .get('/site-settings', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const data = await getKbSiteSettingsService(c.get('orgId')!);

      return c.json({ success: true as const, data });
    } catch (error) {
      return handleError(c, error, 'Failed to load help center settings');
    }
  })
  .put(
    '/site-settings',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZKbSiteSettings),
    async (c) => {
      try {
        const data = await updateKbSiteSettingsService(c.get('orgId')!, c.req.valid('json'));

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to save help center settings');
      }
    }
  )
  .get('/usage', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const data = await getOrganizationKbPageUsageService(organizationId, user.id);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to get page usage');
    }
  })
  .get('/', authMiddleware, orgMemberMiddleware, zValidator('query', ZListKbPagesQuery), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const query = c.req.valid('query');

      if (query.organizationId !== organizationId) {
        return c.json({ success: false, error: 'Organization mismatch', code: 'FORBIDDEN' }, 403);
      }

      const data = await listKbPagesService(organizationId, user.id, c.get('userRole')!, query);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list pages');
    }
  })
  .post('/', authMiddleware, orgMemberMiddleware, zValidator('json', ZCreateKbPage), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const body = c.req.valid('json');

      if (body.organizationId !== organizationId) {
        return c.json({ success: false, error: 'Organization mismatch', code: 'FORBIDDEN' }, 403);
      }

      const data = await createKbPageService(user.id, c.get('userRole')!, body);

      return c.json({ success: true, data }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to create page');
    }
  })
  .post('/import', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const body = await c.req.parseBody();
      const file = body.file;

      if (!(file instanceof File)) {
        throw new AppError('File is required', ErrorCodes.VALIDATION_ERROR, 400);
      }

      const data = await importKbPageService({
        ownerId: user.id,
        roleId: c.get('userRole')!,
        organizationId,
        file
      });

      return c.json({ success: true, data }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to import page');
    }
  })
  .get('/templates', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const organizationId = c.get('orgId')!;
      const data = await listKbPageTemplatesService(organizationId, c.get('userRole')!);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list page templates');
    }
  })
  .get('/sidebar', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      await ensureKbWelcomePage(organizationId, c.get('userRole')!);
      const data = await listKbPagesSidebarService(organizationId, user.id, c.get('userRole')!);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list sidebar pages');
    }
  })
  .get('/trash', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const data = await listTrashedKbPagesService(organizationId, user.id);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list trashed pages');
    }
  })
  .post(
    '/from-template',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('json', ZCreateKbPageFromTemplate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const body = c.req.valid('json');

        if (body.organizationId !== organizationId) {
          return c.json({ success: false, error: 'Organization mismatch', code: 'FORBIDDEN' }, 403);
        }

        const data = await createKbPageFromTemplateService(user.id, organizationId, c.get('userRole')!, body);

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create page from template');
      }
    }
  )
  .post(
    '/from-built-in-template',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('json', ZCreateKbPageFromBuiltInTemplate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const body = c.req.valid('json');

        if (body.organizationId !== organizationId) {
          return c.json({ success: false, error: 'Organization mismatch', code: 'FORBIDDEN' }, 403);
        }

        const data = await createKbPageFromBuiltInTemplateService(user.id, organizationId, c.get('userRole')!, body);

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create page from built-in template');
      }
    }
  )
  .get('/mention-members', authMiddleware, orgTeamMemberMiddleware, async (c) => {
    try {
      const organizationId = c.req.header('cio-org-id')!;
      const data = await listKbMentionMembersService(organizationId);

      return c.json({ success: true as const, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list team members');
    }
  })
  .get('/spaces', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      await ensureKbWelcomePage(c.get('orgId')!, c.get('userRole')!);
      const data = await listKbSpacesService(c.get('orgId')!, c.get('userRole')!);

      return c.json({ success: true as const, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list spaces');
    }
  })
  .post('/spaces', authMiddleware, orgMemberMiddleware, zValidator('json', ZCreateKbSpace), async (c) => {
    try {
      const user = c.get('user')!;
      const data = await createKbSpaceService(c.get('orgId')!, user.id, c.get('userRole')!, c.req.valid('json'));

      return c.json({ success: true as const, data }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to create space');
    }
  })
  .put('/spaces/order', authMiddleware, orgMemberMiddleware, zValidator('json', ZReorderKbSpaces), async (c) => {
    try {
      const data = await reorderKbSpacesService(c.get('orgId')!, c.get('userRole')!, c.req.valid('json'));

      return c.json({ success: true as const, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to reorder spaces');
    }
  })
  .put(
    '/spaces/:spaceId',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbSpaceIdParam),
    zValidator('json', ZUpdateKbSpace),
    async (c) => {
      try {
        const { spaceId } = c.req.valid('param');
        const data = await updateKbSpaceService(c.get('orgId')!, c.get('userRole')!, spaceId, c.req.valid('json'));

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update space');
      }
    }
  )
  .get('/review', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const data = await listKbPagesNeedingReviewService(c.get('orgId')!, c.get('userRole')!);

      return c.json({ success: true as const, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list pages that need review');
    }
  })
  .post('/:kbPageId/publish', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const { kbPageId } = c.req.valid('param');
      const data = await publishKbPageService(c.get('orgId')!, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true as const, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to publish page');
    }
  })
  .post('/:kbPageId/unpublish', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const { kbPageId } = c.req.valid('param');
      const data = await unpublishKbPageService(c.get('orgId')!, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true as const, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to move page back to draft');
    }
  })
  .put(
    '/:kbPageId/owner',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZUpdateKbPageOwner),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { kbPageId } = c.req.valid('param');
        const data = await updateKbPageOwnerService(
          c.get('orgId')!,
          user.id,
          c.get('userRole')!,
          kbPageId,
          c.req.valid('json')
        );

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to change page owner');
      }
    }
  )
  .put(
    '/:kbPageId/verification',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZVerifyKbPage),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { kbPageId } = c.req.valid('param');
        const data = await verifyKbPageService(
          c.get('orgId')!,
          user.id,
          c.get('userRole')!,
          kbPageId,
          c.req.valid('json')
        );

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to verify page');
      }
    }
  )
  .delete(
    '/:kbPageId/verification',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { kbPageId } = c.req.valid('param');
        const data = await removeKbPageVerificationService(c.get('orgId')!, user.id, c.get('userRole')!, kbPageId);

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to remove page verification');
      }
    }
  )
  .get('/:kbPageId', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const { kbPageId } = c.req.valid('param');
      const data = await getKbPageService(organizationId, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to get page');
    }
  })
  .get('/:kbPageId/tags', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const { kbPageId } = c.req.valid('param');
      const data = await getKbPageTagsService(organizationId, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to fetch page tags');
    }
  })
  .put(
    '/:kbPageId/tags',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZKbPageTagAssignment),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await replaceKbPageTagsService(organizationId, user.id, c.get('userRole')!, kbPageId, body);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to assign page tags');
      }
    }
  )
  .put(
    '/:kbPageId/visibility',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZUpdateKbPageVisibility),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await updateKbPageVisibilityService(organizationId, user.id, c.get('userRole')!, kbPageId, body);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update page visibility');
      }
    }
  )
  .put(
    '/:kbPageId',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZUpdateKbPage),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await updateKbPageService(organizationId, user.id, c.get('userRole')!, kbPageId, body);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update page');
      }
    }
  )
  .post(
    '/:kbPageId/duplicate',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZDuplicateKbPage),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await duplicateKbPageService(organizationId, user.id, c.get('userRole')!, kbPageId, body);

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to duplicate page');
      }
    }
  )
  .get('/:kbPageId/lessons', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const { kbPageId } = c.req.valid('param');
      const data = await listKbPageLessonsService(organizationId, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true, data });
    } catch (error) {
      return handleError(c, error, 'Failed to list lessons that cite the page');
    }
  })
  .post(
    '/:kbPageId/lessons',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZCreateLessonFromKbPage),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await createLessonFromKbPageService(organizationId, user.id, c.get('userRole')!, kbPageId, body);

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create a lesson from the page');
      }
    }
  )
  .post(
    '/:kbPageId/lessons/confirm',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const data = await confirmKbPageLessonsService(organizationId, user.id, c.get('userRole')!, kbPageId);

        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to mark lessons as still right');
      }
    }
  )
  .get('/:kbPageId/markdown', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const { kbPageId } = c.req.valid('param');
      const data = await getKbPageMarkdownService(organizationId, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to export page as Markdown');
    }
  })
  .post(
    '/:kbPageId/convert-to-template',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const data = await convertKbPageToTemplateService(organizationId, user.id, c.get('userRole')!, kbPageId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to convert page to template');
      }
    }
  )
  .post(
    '/:kbPageId/unset-template',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const data = await unsetKbPageTemplateService(organizationId, user.id, c.get('userRole')!, kbPageId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to remove page template');
      }
    }
  )
  .get(
    '/:kbPageId/convert-to-course',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const data = await getKbPageCourseOutlineSourceService(organizationId, user.id, c.get('userRole')!, kbPageId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load page tree for course');
      }
    }
  )
  .post(
    '/:kbPageId/convert-to-course',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZConvertKbPageToCourse),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await convertKbPageToCourseService(organizationId, user.id, c.get('userRole')!, kbPageId, body);

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to convert page to course');
      }
    }
  )
  .delete('/:kbPageId', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const { kbPageId } = c.req.valid('param');
      const data = await deleteKbPageService(organizationId, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to delete page');
    }
  })
  .post('/:kbPageId/favorite', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const { kbPageId } = c.req.valid('param');
      const data = await favoriteKbPageService(organizationId, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to favorite page');
    }
  })
  .delete(
    '/:kbPageId/favorite',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const data = await unfavoriteKbPageService(organizationId, user.id, c.get('userRole')!, kbPageId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to unfavorite page');
      }
    }
  )
  .get('/:kbPageId/shares', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const { kbPageId } = c.req.valid('param');
      const data = await listKbPageSharesService(organizationId, user.id, c.get('userRole')!, kbPageId);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list page shares');
    }
  })
  .put(
    '/:kbPageId/shares',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZReplaceKbPageShares),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await replaceKbPageSharesService(organizationId, user.id, c.get('userRole')!, kbPageId, body);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update page shares');
      }
    }
  )
  .post('/:kbPageId/restore', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageIdParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.get('orgId')!;
      const { kbPageId } = c.req.valid('param');
      const data = await restoreKbPageService(organizationId, user.id, kbPageId);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to restore page');
    }
  })
  .delete(
    '/:kbPageId/permanent',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const data = await permanentDeleteKbPageService(organizationId, user.id, kbPageId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to permanently delete page');
      }
    }
  )
  .get(
    '/:kbPageId/comment-threads',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const data = await listKbPageCommentThreadsService(organizationId, user.id, c.get('userRole')!, kbPageId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to list page comment threads');
      }
    }
  )
  .post(
    '/:kbPageId/comment-threads',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZCreateKbPageCommentThread),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await createKbPageCommentThreadService(
          organizationId,
          user.id,
          c.get('userRole')!,
          kbPageId,
          body
        );

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create page comment thread');
      }
    }
  )
  .post(
    '/:kbPageId/comment-threads/ai-review',
    authMiddleware,
    orgMemberMiddleware,
    kbAiEnabledMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('json', ZAiKbPageCommentReview),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await createAiKbPageCommentReviewService(
          organizationId,
          user.id,
          c.get('userRole')!,
          kbPageId,
          body
        );

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create AI page comment review');
      }
    }
  )
  .post(
    '/:kbPageId/comment-threads/:threadId/replies',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageCommentThreadIdParam),
    zValidator('json', ZCreateKbPageCommentReply),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId, threadId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await createKbPageCommentReplyService(
          organizationId,
          user.id,
          c.get('userRole')!,
          kbPageId,
          threadId,
          body
        );

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create page comment reply');
      }
    }
  )
  .patch(
    '/:kbPageId/comment-threads/:threadId',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageCommentThreadIdParam),
    zValidator('json', ZUpdateKbPageCommentThread),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId, threadId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await updateKbPageCommentThreadService(
          organizationId,
          user.id,
          c.get('userRole')!,
          kbPageId,
          threadId,
          body
        );

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update page comment thread');
      }
    }
  )
  .patch(
    '/:kbPageId/comments/:commentId',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageCommentIdParam),
    zValidator('json', ZUpdateKbPageComment),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId, commentId } = c.req.valid('param');
        const body = c.req.valid('json');
        const data = await updateKbPageCommentService(
          organizationId,
          user.id,
          c.get('userRole')!,
          kbPageId,
          commentId,
          body
        );

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update page comment');
      }
    }
  )
  .delete(
    '/:kbPageId/comments/:commentId',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageCommentIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId, commentId } = c.req.valid('param');
        const data = await deleteKbPageCommentService(organizationId, user.id, c.get('userRole')!, kbPageId, commentId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete page comment');
      }
    }
  )
  .get(
    '/:kbPageId/comment-threads/stream',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');

        await assertKbPageCommentStreamAccess(organizationId, user.id, c.get('userRole')!, kbPageId);

        return streamSSE(c, async (stream) => {
          let unsubscribe: (() => Promise<void>) | null = null;

          stream.onAbort(async () => {
            if (unsubscribe) {
              await unsubscribe();
            }
          });

          unsubscribe = await subscribeKbPageCommentEvents(kbPageId, async (event) => {
            await stream.writeSSE({
              event: event.type,
              data: JSON.stringify(event)
            });
          });

          while (true) {
            await stream.writeSSE({ event: 'ping', data: '{}' });
            await stream.sleep(30000);
          }
        });
      } catch (error) {
        return handleError(c, error, 'Failed to stream page comment updates');
      }
    }
  )
  .get(
    '/:kbPageId/versions',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    zValidator('query', ZKbPageVersionHistoryQuery),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId } = c.req.valid('param');
        const { endRange } = c.req.valid('query');
        const data = await getKbPageVersionHistoryService(
          organizationId,
          user.id,
          c.get('userRole')!,
          kbPageId,
          endRange
        );

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to fetch page version history');
      }
    }
  )
  .post(
    '/:kbPageId/versions/:versionId/restore',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageVersionIdParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.get('orgId')!;
        const { kbPageId, versionId } = c.req.valid('param');
        const data = await restoreKbPageVersionService(
          organizationId,
          user.id,
          c.get('userRole')!,
          kbPageId,
          versionId
        );

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to restore page version');
      }
    }
  )
  .route('/:kbPageId/blocks', kbPageBlockRouter);
