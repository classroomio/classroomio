import * as z from 'zod';

import { ZCiteKbPage } from '@cio/utils/validation/kb';
import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { lessonInCourseMiddleware } from '@api/middlewares/lesson-in-course';
import {
  citeKbPageInLessonService,
  listLessonKbCitationsService,
  markLessonKbCitationReviewedService,
  removeLessonKbCitationService
} from '@api/services/kb/citations';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

const ZLessonParam = z.object({ lessonId: z.uuid() });
const ZLessonCitationParam = z.object({ lessonId: z.uuid(), citationId: z.uuid() });

/** Knowledge Base pages a lesson was written from. Course teachers only. */
export const lessonKbCitationRouter = new Hono()
  .get(
    '/',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { lessonId } = c.req.valid('param');
        const data = await listLessonKbCitationsService(courseId, lessonId, c.get('user')!.id);

        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to list cited pages');
      }
    }
  )
  .post(
    '/',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonParam),
    zValidator('json', ZCiteKbPage),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { lessonId } = c.req.valid('param');
        const { kbPageId } = c.req.valid('json');
        const data = await citeKbPageInLessonService(courseId, lessonId, c.get('user')!.id, kbPageId);

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to cite page');
      }
    }
  )
  .post(
    '/:citationId/reviewed',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonCitationParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { lessonId, citationId } = c.req.valid('param');
        const data = await markLessonKbCitationReviewedService(courseId, lessonId, c.get('user')!.id, citationId);

        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to mark the lesson as reviewed');
      }
    }
  )
  .delete(
    '/:citationId',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonCitationParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { lessonId, citationId } = c.req.valid('param');
        const data = await removeLessonKbCitationService(courseId, lessonId, c.get('user')!.id, citationId);

        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to remove citation');
      }
    }
  );
