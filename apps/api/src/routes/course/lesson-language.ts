import {
  ZLessonLanguageCreate,
  ZLessonLanguageGetByLocaleParam,
  ZLessonLanguageGetParam,
  ZLessonLanguageUpdate
} from '@cio/utils/validation/lesson';
import {
  getLessonLanguage,
  listLessonLanguages,
  updateLessonLanguageService,
  upsertLessonLanguageService
} from '@cio/core/services/lesson-language';

import { Hono } from '@api/utils/hono';
import type { TLocale } from '@db/types';
import { b64EnvelopeRewrite } from '@api/middlewares/b64-envelope';
import { authMiddleware } from '@api/middlewares/auth';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { lessonInCourseMiddleware } from '@api/middlewares/lesson-in-course';
import { assertEnrolledStudentContentAccess } from '@api/services/course/access';
import { handleError } from '@api/utils/errors';
import { ContentType } from '@cio/utils/constants';
import { zValidator } from '@hono/zod-validator';

export const lessonLanguageRouter = new Hono()
  .use('*', b64EnvelopeRewrite)
  /**
   * GET /course/:courseId/lesson/:lessonId/language
   * Gets all language translations for a lesson
   * Requires authentication and course membership
   */
  .get(
    '/',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonLanguageGetParam),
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

        const languages = await listLessonLanguages(lessonId);

        return c.json(
          {
            success: true,
            data: languages
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch lesson languages');
      }
    }
  )
  /**
   * GET /course/:courseId/lesson/:lessonId/language/:locale
   * Gets a single lesson language by locale
   * Requires authentication and course membership
   */
  .get(
    '/:locale',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonLanguageGetByLocaleParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { lessonId, locale } = c.req.valid('param');
        await assertEnrolledStudentContentAccess({
          courseId,
          profileId: user.id,
          contentId: lessonId,
          type: ContentType.Lesson
        });

        const language = await getLessonLanguage(lessonId, locale as TLocale);

        if (!language) {
          return c.json(
            {
              success: false,
              error: 'Lesson language not found'
            },
            404
          );
        }

        return c.json(
          {
            success: true,
            data: language
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch lesson language');
      }
    }
  )
  /**
   * POST /course/:courseId/lesson/:lessonId/language
   * Creates or updates a lesson language translation (upsert)
   * Requires authentication and a course team role
   */
  .post(
    '/',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonLanguageGetParam),
    zValidator('json', ZLessonLanguageCreate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { lessonId } = c.req.valid('param');
        const { versionIntent, versionLabel, ...data } = c.req.valid('json');

        const language = await upsertLessonLanguageService(lessonId, data, {
          authorId: user.id,
          versionIntent,
          versionLabel
        });

        return c.json(
          {
            success: true,
            data: language
          },
          201
        );
      } catch (error) {
        return handleError(c, error, 'Failed to create or update lesson language');
      }
    }
  )
  /**
   * PUT /course/:courseId/lesson/:lessonId/language/:locale
   * Updates a lesson language translation
   * Requires authentication and a course team role
   */
  .put(
    '/:locale',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonLanguageGetByLocaleParam),
    zValidator('json', ZLessonLanguageUpdate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { lessonId, locale } = c.req.valid('param');
        const { versionIntent, versionLabel, ...data } = c.req.valid('json');

        const language = await updateLessonLanguageService(lessonId, locale as TLocale, data, {
          authorId: user.id,
          versionIntent,
          versionLabel
        });

        return c.json(
          {
            success: true,
            data: language
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to update lesson language');
      }
    }
  );
