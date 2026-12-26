import * as z from 'zod';

import {
  ZBlockAttach,
  ZBlockCreate,
  ZBlockDuplicate,
  ZBlockHistoryQuery,
  ZBlockLocale,
  ZBlockLocaleUpdate,
  ZBlockUpdate,
  ZHtmlPageCreate,
  ZHtmlPageGenerate,
  ZHtmlPageRename,
  ZPlacementMove,
  ZPlacementUpdate
} from '@cio/utils/validation/block';
import {
  attachLessonBlock,
  createLessonBlock,
  duplicateLessonBlock,
  getLessonBlockHistory,
  getLessonBlocks,
  moveLessonPlacement,
  removeLessonPlacement,
  updateLessonBlock,
  updateLessonBlockLocale,
  updateLessonPlacement
} from '@cio/core/services/block/block';
import { ContentType } from '@cio/utils/constants';

import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';

import { Hono } from '@api/utils/hono';
import { assertEnrolledStudentContentAccess } from '@api/services/course/access';
import { enrichLessonVideoBlocks } from '@api/services/lesson-video/blocks';
import {
  createLessonHtmlPage,
  generateLessonHtmlPage,
  getLessonLibraryHtmlPage,
  renameLessonLibraryHtmlPage
} from '@api/services/lesson/html-page';
import { authMiddleware } from '@api/middlewares/auth';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { lessonInCourseMiddleware } from '@api/middlewares/lesson-in-course';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

const ZLessonParam = z.object({ lessonId: z.uuid() });
const ZHtmlPageParam = z.object({ lessonId: z.uuid(), assetId: z.uuid() });
const ZLessonBlockParam = z.object({ lessonId: z.uuid(), blockId: z.uuid() });
const ZLessonBlockLocaleParam = z.object({ lessonId: z.uuid(), blockId: z.uuid(), locale: ZBlockLocale });
const ZLessonPlacementParam = z.object({ lessonId: z.uuid(), placementId: z.uuid() });

export const lessonBlockRouter = new Hono()
  .get(
    '/',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { lessonId } = c.req.valid('param');

        await assertEnrolledStudentContentAccess({
          courseId,
          profileId: user.id,
          contentId: lessonId,
          type: ContentType.Lesson
        });

        const blocks = await getLessonBlocks(lessonId);
        const viewer = (await isCourseTeamMemberOrOrgAdmin(courseId, user.id)) ? 'team' : 'student';
        const withPlayback = await enrichLessonVideoBlocks(blocks, { courseId, viewer });

        return c.json({ success: true, data: withPlayback }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to fetch lesson blocks');
      }
    }
  )
  .post(
    '/',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonParam),
    zValidator('json', ZBlockCreate),
    async (c) => {
      try {
        const { lessonId } = c.req.valid('param');
        const input = c.req.valid('json');

        const block = await createLessonBlock(lessonId, input, { actorProfileId: c.get('user')?.id ?? null });

        return c.json({ success: true, data: block }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create block');
      }
    }
  )
  .post(
    '/attach',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonParam),
    zValidator('json', ZBlockAttach),
    async (c) => {
      try {
        const { lessonId } = c.req.valid('param');
        const input = c.req.valid('json');

        const block = await attachLessonBlock(lessonId, input, { actorProfileId: c.get('user')?.id ?? null });

        return c.json({ success: true, data: block }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to attach block');
      }
    }
  )
  .post(
    '/html-pages',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonParam),
    zValidator('json', ZHtmlPageCreate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { lessonId } = c.req.valid('param');
        const input = c.req.valid('json');

        const page = await createLessonHtmlPage(lessonId, user.id, input);

        return c.json({ success: true, data: page }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to store HTML page');
      }
    }
  )
  .post(
    '/html-pages/generate',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonParam),
    zValidator('json', ZHtmlPageGenerate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { lessonId } = c.req.valid('param');
        const input = c.req.valid('json');

        const page = await generateLessonHtmlPage(courseId, lessonId, user.id, input);

        return c.json({ success: true, data: page }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to generate HTML page');
      }
    }
  )
  .get(
    '/html-pages/:assetId',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZHtmlPageParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { lessonId, assetId } = c.req.valid('param');
        const page = await getLessonLibraryHtmlPage(lessonId, assetId, user.id);

        return c.json({ success: true, data: page });
      } catch (error) {
        return handleError(c, error, 'Failed to read HTML page');
      }
    }
  )
  .put(
    '/html-pages/:assetId',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZHtmlPageParam),
    zValidator('json', ZHtmlPageRename),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { lessonId, assetId } = c.req.valid('param');
        const input = c.req.valid('json');
        const page = await renameLessonLibraryHtmlPage(lessonId, assetId, user.id, input);

        return c.json({ success: true, data: page });
      } catch (error) {
        return handleError(c, error, 'Failed to rename HTML page');
      }
    }
  )
  .patch(
    '/placements/:placementId',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonPlacementParam),
    zValidator('json', ZPlacementUpdate),
    async (c) => {
      try {
        const { lessonId, placementId } = c.req.valid('param');
        const input = c.req.valid('json');

        const block = await updateLessonPlacement(lessonId, placementId, input);

        return c.json({ success: true, data: block }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update block placement');
      }
    }
  )
  .put(
    '/placements/:placementId/move',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonPlacementParam),
    zValidator('json', ZPlacementMove),
    async (c) => {
      try {
        const { lessonId, placementId } = c.req.valid('param');
        const anchor = c.req.valid('json');

        const block = await moveLessonPlacement(lessonId, placementId, anchor);

        return c.json({ success: true, data: block }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to move block');
      }
    }
  )
  .delete(
    '/placements/:placementId',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonPlacementParam),
    async (c) => {
      try {
        const { lessonId, placementId } = c.req.valid('param');

        const result = await removeLessonPlacement(lessonId, placementId, {
          actorProfileId: c.get('user')?.id ?? null
        });

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to remove block');
      }
    }
  )
  .patch(
    '/:blockId',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonBlockParam),
    zValidator('json', ZBlockUpdate),
    async (c) => {
      try {
        const { lessonId, blockId } = c.req.valid('param');
        const input = c.req.valid('json');

        const block = await updateLessonBlock(lessonId, blockId, input, {
          actorProfileId: c.get('user')?.id ?? null
        });

        return c.json({ success: true, data: block }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update block');
      }
    }
  )
  .put(
    '/:blockId/locale/:locale',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonBlockLocaleParam),
    zValidator('json', ZBlockLocaleUpdate),
    async (c) => {
      try {
        const { lessonId, blockId, locale } = c.req.valid('param');
        const input = c.req.valid('json');

        const block = await updateLessonBlockLocale(lessonId, blockId, locale, input, {
          actorProfileId: c.get('user')?.id ?? null
        });

        return c.json({ success: true, data: block }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update block content');
      }
    }
  )
  .post(
    '/:blockId/duplicate',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonBlockParam),
    zValidator('json', ZBlockDuplicate),
    async (c) => {
      try {
        const { lessonId, blockId } = c.req.valid('param');
        const input = c.req.valid('json');

        const block = await duplicateLessonBlock(lessonId, blockId, input, {
          actorProfileId: c.get('user')?.id ?? null
        });

        return c.json({ success: true, data: block }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to duplicate block');
      }
    }
  )
  .get(
    '/:blockId/history',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonBlockParam),
    zValidator('query', ZBlockHistoryQuery),
    async (c) => {
      try {
        const { lessonId, blockId } = c.req.valid('param');
        const { locale, limit, cursor } = c.req.valid('query');

        const history = await getLessonBlockHistory(lessonId, blockId, locale, { limit, cursor });

        return c.json({ success: true, data: history }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to fetch block history');
      }
    }
  );
