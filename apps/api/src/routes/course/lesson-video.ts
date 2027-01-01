import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { lessonInCourseMiddleware } from '@api/middlewares/lesson-in-course';
import { handleError } from '@api/utils/errors';
import { getCourseById, getOrgIdByCourseId } from '@cio/db/queries/course';
import { getLessonById } from '@cio/db/queries/lesson';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  ZLessonVideoExplainBody,
  ZLessonVideoOfLessonQuery,
  ZLessonVideoQuery,
  ZLessonVideoSettingsBody,
  type TLessonVideoExplainBody,
  type TLessonVideoLanguage,
  type TLessonVideoOfLessonQuery,
  type TLessonVideoSettingsBody
} from '@cio/utils/validation/lesson-video';
import { zValidator } from '@hono/zod-validator';

import { requireLessonVideoService } from '@api/services/lesson-video/config';
import { prepareLessonVideo, prepareStudioVoice } from '@api/services/lesson-video/generate';
import {
  approveLessonVideo,
  deleteLessonVideo,
  getLessonVideoWithProgress,
  issueLessonVideoEditToken,
  requireRef,
  unapproveLessonVideo
} from '@api/services/lesson-video/read';
import { attachLessonVideoBlock } from '@api/services/lesson-video/blocks';
import { handleLessonVideoError, handleUnreadableLessonVideo } from '@api/services/lesson-video/http';
import { resolveLessonVideoSettings, saveLessonVideoSettings } from '@api/services/lesson-video/settings';
import { getLessonVideoMonth } from '@api/services/lesson-video/monthly-limit';
import { getLessonTextLength } from '@api/services/lesson-video/source';
import { singleEvent, sseResponse } from '@api/services/lesson-video/stream';
import { addLessonVideoToLibrary } from '@api/services/lesson-video/library';

async function resolveLesson(courseId: string, lessonId: string, orgHeader: string | undefined) {
  const orgId = await getOrgIdByCourseId(courseId);
  if (!orgId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  if (orgHeader && orgHeader !== orgId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  const lesson = await getLessonById(lessonId);
  if (!lesson || lesson.courseId !== courseId) {
    throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
  }

  const course = (await getCourseById(courseId))[0];

  return { orgId, lesson, courseTitle: course?.title ?? '' };
}

/**
 * Explain a lesson as a video. The video itself is produced by the ClassroomIO video service;
 * this route checks the pointer for the lesson's current text, relays the service's `op`, `clip`,
 * `done` and `error` events, records the pointer and meters the service's signed usage receipt.
 * A stored video is replayed with a fresh playback token and charges nothing.
 */
export const lessonVideoRouter = new Hono()
  .post(
    '/:lessonId/explain-video',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('json', ZLessonVideoExplainBody),
    async (c) => {
      try {
        requireLessonVideoService();

        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const body = c.req.valid('json') as TLessonVideoExplainBody;

        const { orgId, lesson, courseTitle } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const settings = await resolveLessonVideoSettings({
          organizationId: orgId,
          lessonId,
          language: body.language,
          requested: { theme: body.theme, voice: body.voice }
        });

        const run = await prepareLessonVideo({
          organizationId: orgId,
          userId: user.id,
          courseId,
          lessonId,
          lessonTitle: lesson.title,
          courseTitle,
          language: body.language,
          theme: settings.theme,
          voice: settings.voice ? 'cloud' : 'browser',
          force: body.force ?? false,
          regenerationKey: body.force ? (body.regenerationKey ?? crypto.randomUUID()) : undefined,
          viewer: 'team',
          signal: c.req.raw.signal
        });

        if (run.cached) {
          return sseResponse(singleEvent(run.event));
        }

        return sseResponse(run.events);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to generate the lesson video');
      }
    }
  )
  .get(
    '/:lessonId/explain-video',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const { language, videoId } = c.req.valid('query') as TLessonVideoOfLessonQuery;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const found = await getLessonVideoWithProgress({
          organizationId: orgId,
          lessonId,
          language,
          videoId,
          viewer: 'team'
        });
        if ('error' in found) return handleUnreadableLessonVideo(c, found, 'Failed to read the lesson video');

        const { video, languagesBeingMade } = found;
        const monthlyVideos = await getLessonVideoMonth(orgId, c.get('user')!.id);
        const textLength = await getLessonTextLength(lessonId, language);

        if (!video) {
          const { playerOrigin } = requireLessonVideoService();

          return c.json(
            {
              success: false as const,
              error: 'No video for this lesson yet',
              code: ErrorCodes.LESSON_VIDEO_NOT_FOUND,
              playerOrigin,
              monthlyVideos,
              textLength,
              languagesBeingMade
            },
            404
          );
        }

        return c.json(
          { success: true as const, data: { ...video, monthlyVideos, textLength, languagesBeingMade } },
          200
        );
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to read the lesson video');
      }
    }
  )
  .post(
    '/:lessonId/explain-video/approve',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const { language, videoId } = c.req.valid('query') as TLessonVideoOfLessonQuery;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));

        const video = await approveLessonVideo({ organizationId: orgId, lessonId, language, videoId, viewer: 'team' });

        return c.json({ success: true as const, data: video }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to publish the lesson video');
      }
    }
  )
  .post(
    '/:lessonId/explain-video/unpublish',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const { language, videoId } = c.req.valid('query') as TLessonVideoOfLessonQuery;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));

        const video = await unapproveLessonVideo({
          organizationId: orgId,
          lessonId,
          language,
          videoId,
          viewer: 'team'
        });

        return c.json({ success: true as const, data: video }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to unpublish the lesson video');
      }
    }
  )
  .post(
    '/:lessonId/explain-video/edit-token',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const { language, videoId } = c.req.valid('query') as TLessonVideoOfLessonQuery;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const editToken = await issueLessonVideoEditToken({ organizationId: orgId, lessonId, language, videoId });

        return c.json({ success: true as const, data: editToken }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to issue an edit token for the lesson video');
      }
    }
  )
  .post(
    '/:lessonId/explain-video/voice',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const { language, videoId } = c.req.valid('query') as TLessonVideoOfLessonQuery;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const ref = await requireRef({ organizationId: orgId, lessonId, language, videoId });
        const events = await prepareStudioVoice({ ref, userId: user.id });

        return sseResponse(events);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to add the studio voice to the lesson video');
      }
    }
  )
  .patch(
    '/:lessonId/explain-video/settings',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoOfLessonQuery),
    zValidator('json', ZLessonVideoSettingsBody),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const { language, videoId } = c.req.valid('query') as TLessonVideoOfLessonQuery;
        const settings = c.req.valid('json') as TLessonVideoSettingsBody;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const { serviceVideoId } = await requireRef({ organizationId: orgId, lessonId, language, videoId });
        const saved = await saveLessonVideoSettings({
          organizationId: orgId,
          lessonId,
          language,
          serviceVideoId,
          settings
        });

        return c.json({ success: true as const, data: saved }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to save the lesson video settings');
      }
    }
  )
  .post(
    '/:lessonId/explain-video/attach',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));

        const { block, created } = await attachLessonVideoBlock({
          courseId,
          lessonId,
          language,
          actorProfileId: c.get('user')?.id ?? null
        });

        return c.json({ success: true as const, data: { blockId: block.id, created } }, created ? 201 : 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to add the lesson video to the lesson');
      }
    }
  )
  .post(
    '/:lessonId/explain-video/library',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const { language, videoId } = c.req.valid('query') as TLessonVideoOfLessonQuery;

        const { orgId, lesson } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const added = await addLessonVideoToLibrary({
          organizationId: orgId,
          lessonId,
          lessonTitle: lesson.title,
          language,
          videoId,
          profileId: c.get('user')!.id
        });

        return c.json({ success: true as const, data: added }, added.created ? 201 : 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to add the lesson video to the media library');
      }
    }
  )
  .delete(
    '/:lessonId/explain-video',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const { language, videoId } = c.req.valid('query') as TLessonVideoOfLessonQuery;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));

        const result = await deleteLessonVideo({ organizationId: orgId, lessonId, language, videoId });

        return c.json({ success: true as const, data: result }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to delete the lesson video');
      }
    }
  );
