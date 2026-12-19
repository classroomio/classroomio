import { Hono } from '@api/utils/hono';
import { assertCourseTeamAccess, assertLessonInCourse } from '@api/services/v1/shared';
import { getCourseById } from '@cio/db/queries/course';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from './docs';
import {
  ZPublicApiCourseParam,
  ZPublicApiLessonParam,
  ZPublicApiLessonVideoBody,
  ZPublicApiLessonVideoDeleted,
  ZPublicApiLessonVideoQuery,
  ZPublicApiLessonVideoResponse
} from '@cio/utils/validation/public-api';
import type { TLessonVideoLanguage } from '@cio/utils/validation/lesson-video';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { isValidUuid } from '@cio/utils/validation';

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

const TAG = 'Lesson Video';

async function* singleEvent(event: LessonVideoStreamEvent) {
  yield event;
}

const STREAM_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no'
};

function assertLessonVideoParams(courseId: string, lessonId: string): void {
  if (!isValidUuid(courseId) || !isValidUuid(lessonId)) {
    throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
  }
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
 * The lesson's explainer video, produced by the ClassroomIO video service. Generating relays the
 * service's `op`, `clip`, `done` and `error` events and spends AI credits once per distinct lesson
 * text; reading, approving and playing a stored video is free. Self-hosted instances without a
 * video service answer 501 with the protocol location.
 */
export const v1CourseLessonVideoRouter = new Hono()
  .post(
    '/',
    describeRoute({
      description:
        'Explain a lesson as a video. Streams `op`, `clip` and `done` events as SSE, or one JSON document with ?stream=false. Repeating it for the same lesson text costs nothing. Needs course:write.',
      tags: [TAG],
      responses: {
        200: jsonResponse(
          'Streamed video events, or the video reference when stream=false',
          itemResponse(ZPublicApiLessonVideoResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        402: { description: 'The organization is out of AI credits' },
        403: errorResponses.forbidden,
        404: { description: 'Course or lesson not found' },
        429: mcpRateLimitResponse,
        501: { description: 'No lesson video service is configured on this instance' },
        503: { description: 'The lesson video service is unreachable' }
      }
    }),
    validator('param', ZPublicApiCourseParam.merge(ZPublicApiLessonParam)),
    validator('query', ZPublicApiLessonVideoQuery),
    validator('json', ZPublicApiLessonVideoBody),
    async (c) => {
      try {
        requireLessonVideoService();

        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { courseId, lessonId } = c.req.valid('param');
        const body = c.req.valid('json');
        const wantsJson = c.req.query('stream') === 'false';

        assertLessonVideoParams(courseId, lessonId);
        await assertCourseTeamAccess(orgId, actorId, courseId);
        const lesson = await assertLessonInCourse(courseId, lessonId);
        const course = (await getCourseById(courseId))[0];

        const abort = new AbortController();
        c.req.raw.signal.addEventListener('abort', () => abort.abort());

        const run = await prepareLessonVideo({
          organizationId: orgId,
          userId: actorId ?? '00000000-0000-0000-0000-000000000000',
          courseId,
          lessonId,
          lessonTitle: lesson.title,
          courseTitle: course?.title ?? '',
          language: body.language,
          theme: body.theme,
          force: body.force ?? false,
          viewer: 'team',
          signal: abort.signal
        });

        if (wantsJson) {
          let done: Record<string, unknown> = {};

          if (run.cached) {
            done = { ...run.event.data };
          } else {
            for await (const event of run.events) {
              if (event.event === 'done') done = event.data;
            }
          }

          const { playerOrigin } = requireLessonVideoService();
          const playback = done.playback as Record<string, unknown> | undefined;

          return c.json(
            {
              success: true as const,
              data: {
                videoId: done.videoId as string,
                status: (done.status as string) ?? 'draft',
                language: body.language,
                playerOrigin,
                cached: Boolean(done.cached),
                metered: Boolean(done.metered),
                playback
              }
            },
            200
          );
        }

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
    '/',
    describeRoute({
      description:
        'Read the lesson video that the video service currently holds, with a short-lived playback token. Needs course:read.',
      tags: [TAG],
      responses: {
        200: jsonResponse('Lesson video reference with a playback token', itemResponse(ZPublicApiLessonVideoResponse)),
        401: errorResponses.unauthorized,
        403: errorResponses.forbidden,
        404: { description: 'No video for this lesson yet' },
        429: mcpRateLimitResponse,
        501: { description: 'No lesson video service is configured on this instance' }
      }
    }),
    validator('param', ZPublicApiCourseParam.merge(ZPublicApiLessonParam)),
    validator('query', ZPublicApiLessonVideoQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { courseId, lessonId } = c.req.valid('param');
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        assertLessonVideoParams(courseId, lessonId);
        await assertCourseTeamAccess(orgId, actorId, courseId);
        await assertLessonInCourse(courseId, lessonId);

        const video = await getLessonVideoForLesson({
          organizationId: orgId,
          courseId,
          lessonId,
          userId: actorId ?? '00000000-0000-0000-0000-000000000000',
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
    '/approve',
    describeRoute({
      description: 'Approve the lesson video so students can watch it. Needs course:write.',
      tags: [TAG],
      responses: {
        200: jsonResponse('The published lesson video', itemResponse(ZPublicApiLessonVideoResponse)),
        401: errorResponses.unauthorized,
        403: errorResponses.forbidden,
        404: { description: 'No video for this lesson yet' },
        429: mcpRateLimitResponse,
        501: { description: 'No lesson video service is configured on this instance' }
      }
    }),
    validator('param', ZPublicApiCourseParam.merge(ZPublicApiLessonParam)),
    validator('query', ZPublicApiLessonVideoQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { courseId, lessonId } = c.req.valid('param');
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        assertLessonVideoParams(courseId, lessonId);
        await assertCourseTeamAccess(orgId, actorId, courseId);
        await assertLessonInCourse(courseId, lessonId);

        const video = await approveLessonVideo({ organizationId: orgId, lessonId, language, viewer: 'team' });

        return c.json({ success: true as const, data: video }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to publish the lesson video');
      }
    }
  )
  .post(
    '/unpublish',
    describeRoute({
      description: 'Hide a published lesson video again, leaving it as a draft. Needs course:write.',
      tags: [TAG],
      responses: {
        200: jsonResponse('The draft lesson video', itemResponse(ZPublicApiLessonVideoResponse)),
        401: errorResponses.unauthorized,
        403: errorResponses.forbidden,
        404: { description: 'No video for this lesson yet' },
        429: mcpRateLimitResponse,
        501: { description: 'No lesson video service is configured on this instance' }
      }
    }),
    validator('param', ZPublicApiCourseParam.merge(ZPublicApiLessonParam)),
    validator('query', ZPublicApiLessonVideoQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { courseId, lessonId } = c.req.valid('param');
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        assertLessonVideoParams(courseId, lessonId);
        await assertCourseTeamAccess(orgId, actorId, courseId);
        await assertLessonInCourse(courseId, lessonId);

        const video = await unapproveLessonVideo({ organizationId: orgId, lessonId, language, viewer: 'team' });

        return c.json({ success: true as const, data: video }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to unpublish the lesson video');
      }
    }
  )
  .delete(
    '/',
    describeRoute({
      description: 'Delete the lesson video from the video service. Needs course:write.',
      tags: [TAG],
      responses: {
        200: jsonResponse('The deleted video id', itemResponse(ZPublicApiLessonVideoDeleted)),
        401: errorResponses.unauthorized,
        403: errorResponses.forbidden,
        404: { description: 'No video for this lesson yet' },
        429: mcpRateLimitResponse,
        501: { description: 'No lesson video service is configured on this instance' }
      }
    }),
    validator('param', ZPublicApiCourseParam.merge(ZPublicApiLessonParam)),
    validator('query', ZPublicApiLessonVideoQuery),
    async (c) => {
      try {
        requireLessonVideoService();

        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { courseId, lessonId } = c.req.valid('param');
        const language = c.req.valid('query').language as TLessonVideoLanguage;

        assertLessonVideoParams(courseId, lessonId);
        await assertCourseTeamAccess(orgId, actorId, courseId);
        await assertLessonInCourse(courseId, lessonId);

        const result = await deleteLessonVideo({ organizationId: orgId, lessonId, language });

        return c.json({ success: true as const, data: result }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to delete the lesson video');
      }
    }
  );
