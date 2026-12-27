import * as z from 'zod';

import { ZCiteKbPage, ZKbPageReadProgress, ZUpdateKbPageCitation } from '@cio/utils/validation/kb';
import { ContentType } from '@cio/utils/constants';
import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { lessonInCourseMiddleware } from '@api/middlewares/lesson-in-course';
import { assertEnrolledStudentContentAccess } from '@api/services/course/access';
import {
  citeKbPageInLessonService,
  getLessonKbCitationPageService,
  listLessonKbCitationsService,
  markLessonKbCitationReviewedService,
  recordLessonKbPageReadService,
  removeLessonKbCitationService,
  updateLessonKbCitationService
} from '@api/services/kb/citations';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

const ZLessonParam = z.object({ lessonId: z.uuid() });
const ZLessonCitationParam = z.object({ lessonId: z.uuid(), citationId: z.uuid() });

function assertLessonAccess(courseId: string, profileId: string, lessonId: string) {
  return assertEnrolledStudentContentAccess({ courseId, profileId, contentId: lessonId, type: ContentType.Lesson });
}

/**
 * Knowledge Base pages a lesson builds on. Course members read them and record their reading; course teachers cite,
 * set up and remove them.
 */
export const lessonKbCitationRouter = new Hono()
  .get(
    '/',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const userId = c.get('user')!.id;
        const { lessonId } = c.req.valid('param');
        await assertLessonAccess(courseId, userId, lessonId);
        const data = await listLessonKbCitationsService(courseId, lessonId, userId);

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
        const { kbPageId, ...settings } = c.req.valid('json');
        const data = await citeKbPageInLessonService(courseId, lessonId, c.get('user')!.id, kbPageId, settings);

        return c.json({ success: true, data }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to cite page');
      }
    }
  )
  .patch(
    '/:citationId',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonCitationParam),
    zValidator('json', ZUpdateKbPageCitation),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { lessonId, citationId } = c.req.valid('param');
        const data = await updateLessonKbCitationService(
          courseId,
          lessonId,
          c.get('user')!.id,
          citationId,
          c.req.valid('json')
        );

        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to update citation');
      }
    }
  )
  .get(
    '/:citationId/page',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonCitationParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const userId = c.get('user')!.id;
        const { lessonId, citationId } = c.req.valid('param');
        await assertLessonAccess(courseId, userId, lessonId);
        const data = await getLessonKbCitationPageService(courseId, lessonId, userId, citationId);

        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to load the cited page');
      }
    }
  )
  .put(
    '/:citationId/read',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonCitationParam),
    zValidator('json', ZKbPageReadProgress),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const userId = c.get('user')!.id;
        const { lessonId, citationId } = c.req.valid('param');
        await assertLessonAccess(courseId, userId, lessonId);
        const data = await recordLessonKbPageReadService(courseId, lessonId, userId, citationId, c.req.valid('json'));

        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to record reading progress');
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
