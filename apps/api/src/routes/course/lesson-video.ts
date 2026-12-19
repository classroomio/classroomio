import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { lessonInCourseMiddleware } from '@api/middlewares/lesson-in-course';
import { handleError } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { getCourseById, getOrgIdByCourseId } from '@cio/db/queries/course';
import { getLessonById } from '@cio/db/queries/lesson';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { isValidUuid } from '@cio/utils/validation';
import {
  ZLessonVideoExplainBody,
  ZLessonVideoScriptQuery,
  type TLessonVideoExplainBody,
  type TLessonVideoLanguage
} from '@cio/utils/validation/lesson-video';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';

import { streamLessonVideo, type LessonVideoEvent } from '@api/services/lesson-video/generate';
import { getLessonVideoClipBuffer, getLessonVideoRecord, toScriptView } from '@api/services/lesson-video/read';
import { isSelfHosted } from '@api/services/lesson-video/config';

const ZClipParam = z.object({ segmentIndex: z.coerce.number().int().min(0) });

const STREAM_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no'
};

function sseFrame(event: LessonVideoEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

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
 * Streams a lesson's explainer video script as SSE: the first step arrives in about a
 * second, each `say` is followed by its narration clip, and `done` carries the stored
 * video id. A cached script replays the same events with no model call and no charge.
 * `?stream=false` collects the run into one JSON document for API and MCP callers.
 */
export const lessonVideoRouter = new Hono()
  .post(
    '/:lessonId/explain-video',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('json', ZLessonVideoExplainBody),
    async (c) => {
      const courseId = c.req.param('courseId')!;
      const lessonId = c.req.param('lessonId')!;
      if (!isValidUuid(lessonId)) return invalidIdResponse(c, 'lesson');

      const user = c.get('user')!;
      const body = c.req.valid('json') as TLessonVideoExplainBody;
      const wantsJson = c.req.query('stream') === 'false';

      try {
        const { orgId, lesson, courseTitle } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const abort = new AbortController();
        c.req.raw.signal.addEventListener('abort', () => abort.abort());

        const events = streamLessonVideo({
          organizationId: orgId,
          userId: user.id,
          courseId,
          lessonId,
          lessonTitle: lesson.title,
          courseTitle,
          language: body.language,
          force: body.force ?? false,
          selfHosted: isSelfHosted(),
          signal: abort.signal
        });

        if (wantsJson) {
          const lines: unknown[] = [];
          let meta: Record<string, unknown> | null = null;
          let done: Record<string, unknown> | null = null;

          for await (const event of events) {
            if (event.event === 'line') lines.push(event.data);
            if (event.event === 'start') meta = event.data;
            if (event.event === 'done') done = event.data;
          }

          return c.json({ success: true as const, data: { ...meta, ...done, script: lines } }, 200);
        }

        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            try {
              for await (const event of events) {
                controller.enqueue(encoder.encode(sseFrame(event)));
              }
            } catch (error) {
              const message = error instanceof AppError ? error.message : 'Lesson video generation failed';
              const code = error instanceof AppError ? error.code : ErrorCodes.LESSON_VIDEO_GENERATION_FAILED;
              controller.enqueue(encoder.encode(`event: error\ndata: ${JSON.stringify({ code, message })}\n\n`));
            } finally {
              controller.close();
            }
          },
          cancel() {
            abort.abort();
          }
        });

        return c.newResponse(stream, 200, STREAM_HEADERS);
      } catch (error) {
        return handleError(c, error, 'Failed to generate the lesson video');
      }
    }
  )
  .get(
    '/:lessonId/explain-video',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoScriptQuery),
    async (c) => {
      const courseId = c.req.param('courseId')!;
      const lessonId = c.req.param('lessonId')!;

      try {
        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const language = c.req.valid('query').language as TLessonVideoLanguage;
        const record = await getLessonVideoRecord({ organizationId: orgId, lessonId, language });

        if (!record) {
          return c.json(
            { success: false as const, error: 'No video script yet', code: ErrorCodes.LESSON_VIDEO_NOT_FOUND },
            404
          );
        }

        return c.json({ success: true as const, data: toScriptView(record) }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to read the lesson video');
      }
    }
  )
  .get(
    '/:lessonId/explain-video/clips/:segmentIndex',
    authMiddleware,
    courseTeamMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoScriptQuery),
    zValidator('param', ZClipParam),
    async (c) => {
      const courseId = c.req.param('courseId')!;
      const lessonId = c.req.param('lessonId')!;

      try {
        const { orgId } = await resolveLesson(courseId, lessonId, c.req.header('cio-org-id'));
        const language = c.req.valid('query').language as TLessonVideoLanguage;
        const clip = await getLessonVideoClipBuffer({
          organizationId: orgId,
          lessonId,
          language,
          segmentIndex: c.req.valid('param').segmentIndex
        });

        if (!clip) {
          return c.json(
            { success: false as const, error: 'Clip not found', code: ErrorCodes.LESSON_VIDEO_NOT_FOUND },
            404
          );
        }

        return c.newResponse(new Uint8Array(clip.audio), 200, {
          'Content-Type': clip.mimeType,
          'Cache-Control': 'private, max-age=86400'
        });
      } catch (error) {
        return handleError(c, error, 'Failed to read the lesson video clip');
      }
    }
  );
