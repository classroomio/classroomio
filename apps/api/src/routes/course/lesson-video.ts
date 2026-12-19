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
  ZLessonVideoQuery,
  type TLessonVideoExplainBody,
  type TLessonVideoLanguage
} from '@cio/utils/validation/lesson-video';
import { zValidator } from '@hono/zod-validator';

import { requireLessonVideoService } from '@api/services/lesson-video/config';
import { prepareLessonVideo, type LessonVideoStreamEvent } from '@api/services/lesson-video/generate';
import {
  approveLessonVideo,
  deleteLessonVideo,
  getLessonVideoForLesson,
  unapproveLessonVideo
} from '@api/services/lesson-video/read';
import { handleLessonVideoError } from '@api/services/lesson-video/http';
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

function sseResponse(events: AsyncIterable<LessonVideoStreamEvent>, onCancel: () => void) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of events) {
          controller.enqueue(encoder.encode(toSseFrame(event.event, event.data)));
        }
      } catch (error) {
        const message = error instanceof AppError ? error.message : 'Lesson video generation failed';
        const code = error instanceof AppError ? error.code : ErrorCodes.LESSON_VIDEO_GENERATION_FAILED;
        controller.enqueue(encoder.encode(toSseFrame('error', { code, message })));
      } finally {
        controller.close();
      }
    },
    cancel() {
      onCancel();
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

        const abort = new AbortController();
        c.req.raw.signal.addEventListener('abort', () => abort.abort());

        const run = await prepareLessonVideo({
          organizationId: orgId,
          userId: user.id,
          courseId,
          lessonId,
          lessonTitle: lesson.title,
          courseTitle,
          language: body.language,
          theme: body.theme,
          force: body.force ?? false,
          viewer: 'team',
          signal: abort.signal
        });

        if (run.cached) {
          return sseResponse(singleEvent(run.event), () => {});
        }

        return sseResponse(run.events, () => abort.abort());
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
    zValidator('query', ZLessonVideoQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));

        const video = await getLessonVideoForLesson({
          organizationId: orgId,
          courseId,
          lessonId,
          userId: user.id,
          language,
          viewer: 'team'
        });

        if (!video) {
          const { playerOrigin } = requireLessonVideoService();

          return c.json(
            {
              success: false as const,
              error: 'No video for this lesson yet',
              code: ErrorCodes.LESSON_VIDEO_NOT_FOUND,
              playerOrigin
            },
            404
          );
        }

        return c.json({ success: true as const, data: video }, 200);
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
    zValidator('query', ZLessonVideoQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));

        const video = await approveLessonVideo({ organizationId: orgId, lessonId, language, viewer: 'team' });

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
    zValidator('query', ZLessonVideoQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const courseId = c.req.param('courseId')!;
        const lessonId = c.req.param('lessonId')!;
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));

        const video = await unapproveLessonVideo({ organizationId: orgId, lessonId, language, viewer: 'team' });

        return c.json({ success: true as const, data: video }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to unpublish the lesson video');
      }
    }
  )
  .delete(
    '/:lessonId/explain-video',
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

        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));

        const result = await deleteLessonVideo({ organizationId: orgId, lessonId, language });

        return c.json({ success: true as const, data: result }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to delete the lesson video');
      }
    }
  );
