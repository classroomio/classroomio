import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { assertCourseTeamAccess, assertLessonInCourse } from '@api/services/v1/shared';
import { getLessonVideoClipBuffer, getLessonVideoRecord, toScriptView } from '@api/services/lesson-video/read';
import { streamLessonVideo, type LessonVideoEvent } from '@api/services/lesson-video/generate';
import { getCourseById } from '@cio/db/queries/course';
import { isSelfHosted } from '@api/services/lesson-video/config';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from './docs';
import {
  ZPublicApiCourseParam,
  ZPublicApiLessonParam,
  ZPublicApiLessonVideoBody,
  ZPublicApiLessonVideoClipParam,
  ZPublicApiLessonVideoQuery,
  ZPublicApiLessonVideoResponse
} from '@cio/utils/validation/public-api';
import type { TLessonVideoLanguage } from '@cio/utils/validation/lesson-video';
import { AppError, ErrorCodes } from '@api/utils/errors';

const TAG = 'Lesson Video';

const STREAM_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no'
};

function sseFrame(event: LessonVideoEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

/**
 * The lesson's whiteboard explainer video: generate it, read the stored script, or
 * fetch one narration clip. Generation spends AI credits once per distinct lesson text;
 * reading a stored script and its clips is free.
 */
export const v1CourseLessonVideoRouter = new Hono()
  .post(
    '/',
    describeRoute({
      description:
        'Generate a whiteboard explainer video script for a lesson and return it as an SSE stream (or one JSON document with ?stream=false). Cached by lesson text, so repeating the call costs nothing. Any key with the course:write scope may call it.',
      tags: [TAG],
      responses: {
        200: jsonResponse(
          'Streamed scene script, or the complete script when stream=false',
          itemResponse(ZPublicApiLessonVideoResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        402: { description: 'The organization is out of AI credits' },
        403: errorResponses.forbidden,
        404: { description: 'Course or lesson not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseParam.merge(ZPublicApiLessonParam)),
    validator('query', ZPublicApiLessonVideoQuery),
    validator('json', ZPublicApiLessonVideoBody),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { courseId, lessonId } = c.req.valid('param');
        const body = c.req.valid('json');
        const isStream = c.req.query('stream') !== 'false';

        await assertCourseTeamAccess(orgId, actorId, courseId);
        const lesson = await assertLessonInCourse(courseId, lessonId);
        const course = (await getCourseById(courseId))[0];
        const courseTitle = course?.title ?? '';

        const abort = new AbortController();
        c.req.raw.signal.addEventListener('abort', () => abort.abort());

        const events = streamLessonVideo({
          organizationId: orgId,
          userId: actorId ?? '00000000-0000-0000-0000-000000000000',
          courseId,
          lessonId,
          lessonTitle: lesson.title,
          courseTitle,
          language: body.language,
          force: body.force ?? false,
          selfHosted: isSelfHosted(),
          signal: abort.signal
        });

        if (!isStream) {
          const lines: unknown[] = [];
          let meta: Record<string, unknown> = {};
          let done: Record<string, unknown> = {};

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
              for await (const event of events) controller.enqueue(encoder.encode(sseFrame(event)));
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
        return handlePublicApiError(c, error, 'Failed to generate the lesson video');
      }
    }
  )
  .get(
    '/',
    describeRoute({
      description: 'Read the stored explainer script for a lesson, without regenerating it.',
      tags: [TAG],
      responses: {
        200: jsonResponse('Stored scene script', itemResponse(ZPublicApiLessonVideoResponse)),
        401: errorResponses.unauthorized,
        403: errorResponses.forbidden,
        404: { description: 'No stored script for this lesson and language' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseParam.merge(ZPublicApiLessonParam)),
    validator('query', ZPublicApiLessonVideoQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { courseId, lessonId } = c.req.valid('param');
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        await assertCourseTeamAccess(orgId, actorId, courseId);
        await assertLessonInCourse(courseId, lessonId);

        const record = await getLessonVideoRecord({ organizationId: orgId, lessonId, language });

        if (!record) {
          throw new AppError('No video script yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
        }

        return c.json({ success: true as const, data: toScriptView(record) }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to read the lesson video');
      }
    }
  )
  .get(
    '/clips/:segmentIndex',
    describeRoute({
      description: 'Download one narration clip of the stored explainer script as audio.',
      tags: [TAG],
      responses: {
        200: { description: 'Audio bytes', content: { 'audio/mpeg': {} } },
        401: errorResponses.unauthorized,
        403: errorResponses.forbidden,
        404: { description: 'Clip not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseParam.merge(ZPublicApiLessonParam).merge(ZPublicApiLessonVideoClipParam)),
    validator('query', ZPublicApiLessonVideoQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { courseId, lessonId, segmentIndex } = c.req.valid('param');
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        await assertCourseTeamAccess(orgId, actorId, courseId);
        await assertLessonInCourse(courseId, lessonId);

        const clip = await getLessonVideoClipBuffer({ organizationId: orgId, lessonId, language, segmentIndex });

        if (!clip) {
          throw new AppError('Clip not found', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
        }

        return c.newResponse(new Uint8Array(clip.audio), 200, {
          'Content-Type': clip.mimeType,
          'Cache-Control': 'private, max-age=86400'
        });
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to read the lesson video clip');
      }
    }
  );
