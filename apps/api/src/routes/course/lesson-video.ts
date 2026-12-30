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
import {
  prepareLessonVideo,
  prepareStudioVoice,
  type LessonVideoStreamEvent
} from '@api/services/lesson-video/generate';
import {
  approveLessonVideo,
  deleteLessonVideo,
  getLessonVideoForLesson,
  issueLessonVideoEditToken,
  requireRef,
  unapproveLessonVideo
} from '@api/services/lesson-video/read';
import { attachLessonVideoBlock } from '@api/services/lesson-video/blocks';
import { handleLessonVideoError } from '@api/services/lesson-video/http';
import { resolveLessonVideoSettings, saveLessonVideoSettings } from '@api/services/lesson-video/settings';
import { getLanguagesBeingMade, getLessonVideoMonth } from '@api/services/lesson-video/monthly-limit';
import { toSseFrame } from '@api/services/lesson-video/sse';

async function* singleEvent(event: LessonVideoStreamEvent) {
  yield event;
}

const STREAM_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no'
};

/** How often a stream with nothing to say sends a comment, so no proxy takes it for a dead one. */
const QUIET_STREAM_MS = 15_000;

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
 * Sends events as they come. Reads them to the end also when the browser has gone, so a video or voice that was paid for
 * is still saved and charged.
 */
function sseResponse(events: AsyncIterable<LessonVideoStreamEvent>) {
  const encoder = new TextEncoder();
  let isOpen = true;
  let waiting: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (frame: string) => {
        if (isOpen) controller.enqueue(encoder.encode(frame));
      };
      waiting = setInterval(() => send(': waiting\n\n'), QUIET_STREAM_MS);

      try {
        for await (const event of events) {
          send(toSseFrame(event.event, event.data));
        }
      } catch (error) {
        const message = error instanceof AppError ? error.message : 'Lesson video generation failed';
        const code = error instanceof AppError ? error.code : ErrorCodes.LESSON_VIDEO_GENERATION_FAILED;
        if (!isOpen) console.error('lesson-video: a request failed after the browser had left', error);
        send(toSseFrame('error', { code, message }));
      } finally {
        clearInterval(waiting);
        if (isOpen) controller.close();
      }
    },
    cancel() {
      isOpen = false;
      clearInterval(waiting);
    }
  });

  return new Response(stream, { status: 200, headers: STREAM_HEADERS });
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
        const languagesBeingMade = await getLanguagesBeingMade({ organizationId: orgId, lessonId });

        const video = await getLessonVideoForLesson({
          organizationId: orgId,
          lessonId,
          language,
          videoId,
          viewer: 'team'
        });
        const monthlyVideos = await getLessonVideoMonth(orgId);

        if (!video) {
          const { playerOrigin } = requireLessonVideoService();

          return c.json(
            {
              success: false as const,
              error: 'No video for this lesson yet',
              code: ErrorCodes.LESSON_VIDEO_NOT_FOUND,
              playerOrigin,
              monthlyVideos,
              languagesBeingMade
            },
            404
          );
        }

        return c.json({ success: true as const, data: { ...video, monthlyVideos, languagesBeingMade } }, 200);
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
