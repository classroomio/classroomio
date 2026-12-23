import { enforceTokenBalance } from '@cio/core/services/agent/usage';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  getLessonVideoRefByHash,
  getLessonVideoRefByServiceVideoId,
  saveLessonVideoRef
} from '@cio/db/queries/lesson-video-ref';
import type { TLessonVideoLanguage, TLessonVideoTheme } from '@cio/utils/validation/lesson-video';

import { meterLessonVideoGeneration } from './billing';
import {
  LESSON_VIDEO_STREAM_IDLE_TIMEOUT_MS,
  requireLessonVideoService,
  type LessonVideoServiceConfig
} from './config';
import { parseSseFrame, splitSseFrames } from './sse';
import {
  createPlayback,
  isServiceVideoMissing,
  startGeneration,
  type LessonVideoEventName,
  type ServicePlayback
} from './service-client';
import { buildLessonVideoSource, lessonVideoGenerationKey } from './source';

export type LessonVideoStreamEvent = { event: LessonVideoEventName; data: Record<string, unknown> };

export interface LessonVideoRequest {
  organizationId: string;
  userId: string;
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  courseTitle: string;
  language: TLessonVideoLanguage;
  theme: TLessonVideoTheme;
  voice: 'cloud' | 'browser';
  force: boolean;
  regenerationKey?: string;
  viewer: 'team' | 'student';
  signal?: AbortSignal;
}

export type LessonVideoRun =
  | { cached: true; contentHash: string; event: LessonVideoStreamEvent }
  | { cached: false; contentHash: string; events: AsyncGenerator<LessonVideoStreamEvent> };

async function readServiceEvents(
  response: Response,
  onAbort: AbortController
): Promise<AsyncGenerator<LessonVideoStreamEvent>> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  return (async function* relay() {
    try {
      while (true) {
        const idle = setTimeout(() => onAbort.abort(), LESSON_VIDEO_STREAM_IDLE_TIMEOUT_MS);
        const chunk = await reader.read().finally(() => clearTimeout(idle));

        if (chunk.done) break;

        buffer += decoder.decode(chunk.value, { stream: true });
        const { frames, rest } = splitSseFrames(buffer);
        buffer = rest;

        for (const frame of frames) {
          const parsed = parseSseFrame(frame);
          if (!parsed) continue;

          if (parsed.event !== 'op' && parsed.event !== 'clip' && parsed.event !== 'done' && parsed.event !== 'error') {
            continue;
          }

          yield { event: parsed.event, data: parsed.data as Record<string, unknown> };
        }
      }
    } finally {
      reader.cancel().catch(() => {});
    }
  })();
}

/**
 * A regeneration must produce a new video. A service that answers with an id we already hold would
 * have us overwrite — and so silently replace — the video students are watching, so that is an
 * error rather than a save.
 */
async function refuseReusedVideoId(organizationId: string, videoId: string): Promise<void> {
  const existing = await getLessonVideoRefByServiceVideoId({ organizationId, serviceVideoId: videoId });

  if (!existing) return;

  throw new AppError(
    'The lesson video service returned a video that already exists instead of a new one',
    ErrorCodes.LESSON_VIDEO_SERVICE_ERROR,
    502
  );
}

async function* finishGeneration(input: {
  request: LessonVideoRequest;
  contentHash: string;
  config: LessonVideoServiceConfig;
  events: AsyncGenerator<LessonVideoStreamEvent>;
}): AsyncGenerator<LessonVideoStreamEvent> {
  let sawDone = false;

  try {
    for await (const event of input.events) {
      if (event.event === 'done') {
        sawDone = true;

        const videoId = typeof event.data.videoId === 'string' ? event.data.videoId : '';
        const usageReceipt = event.data.usageReceipt ?? null;
        const playback = event.data.playback ?? null;

        if (!videoId)
          throw new AppError('The service finished without a video id', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 502);

        if (input.request.force) await refuseReusedVideoId(input.request.organizationId, videoId);

        await saveLessonVideoRef({
          organizationId: input.request.organizationId,
          courseId: input.request.courseId,
          lessonId: input.request.lessonId,
          serviceVideoId: videoId,
          contentHash: input.contentHash,
          language: input.request.language,
          theme: input.request.theme,
          voiceEnabled: input.request.voice === 'cloud',
          usageReceipt: usageReceipt as Record<string, unknown> | null
        });

        const metering = await meterLessonVideoGeneration({
          organizationId: input.request.organizationId,
          userId: input.request.userId,
          courseId: input.request.courseId,
          lessonId: input.request.lessonId,
          serviceVideoId: videoId,
          serviceKey: input.config.serviceKey,
          receipt: usageReceipt
        });

        yield {
          event: 'done',
          data: { videoId, status: 'draft', cached: false, playback, metered: metering.metered }
        };

        continue;
      }

      yield event;
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('Lesson video generation timed out', ErrorCodes.LESSON_VIDEO_GENERATION_FAILED, 504);
    }

    throw error;
  }

  if (!sawDone) {
    throw new AppError(
      'The lesson video service ended without finishing',
      ErrorCodes.LESSON_VIDEO_GENERATION_FAILED,
      502
    );
  }
}

/**
 * A stored video is worth replaying only while the service still has it. A pointer whose video is
 * gone is a cache miss, not an error, so the request reaches the service and makes a new one.
 */
async function playbackForStored(
  config: LessonVideoServiceConfig,
  request: LessonVideoRequest,
  videoId: string
): Promise<ServicePlayback | null> {
  try {
    return await createPlayback(
      config,
      {
        videoId,
        organizationId: request.organizationId,
        lessonId: request.lessonId,
        viewer: request.viewer
      },
      request.signal
    );
  } catch (error) {
    if (isServiceVideoMissing(error)) return null;

    throw error;
  }
}

/**
 * Resolves one explain-as-video request: a stored video for the lesson's current text is
 * replayed with a fresh playback token and charges nothing; otherwise the balance is checked
 * before the service is called, so an out-of-credits organization gets a 402 rather than an
 * error inside a stream.
 */
export async function prepareLessonVideo(request: LessonVideoRequest): Promise<LessonVideoRun> {
  const config = requireLessonVideoService();
  const source = await buildLessonVideoSource({
    organizationId: request.organizationId,
    lessonId: request.lessonId,
    lessonTitle: request.lessonTitle,
    courseTitle: request.courseTitle,
    language: request.language
  });

  if (!source.text) {
    throw new AppError('This lesson has no text to turn into a video yet', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (!request.force) {
    const stored = await getLessonVideoRefByHash({
      organizationId: request.organizationId,
      lessonId: request.lessonId,
      contentHash: source.hash,
      language: request.language
    });

    if (stored) {
      const replay = await playbackForStored(config, request, stored.serviceVideoId);

      if (replay) {
        return {
          cached: true,
          contentHash: source.hash,
          event: {
            event: 'done',
            data: { videoId: stored.serviceVideoId, status: stored.status, cached: true, playback: replay }
          }
        };
      }
    }
  }

  await enforceTokenBalance(request.organizationId);

  const serviceAbort = new AbortController();
  const forwardAbort = () => serviceAbort.abort();
  request.signal?.addEventListener('abort', forwardAbort, { once: true });

  const idempotencyKey = request.force
    ? request.regenerationKey
    : lessonVideoGenerationKey({ contentHash: source.hash, theme: request.theme, voice: request.voice });

  const response = await startGeneration(
    config,
    {
      organizationId: request.organizationId,
      courseId: request.courseId,
      lessonId: request.lessonId,
      courseTitle: request.courseTitle,
      lessonTitle: request.lessonTitle,
      text: source.text,
      language: request.language,
      theme: request.theme,
      voice: request.voice,
      contentHash: source.hash,
      force: request.force
    },
    serviceAbort.signal,
    idempotencyKey
  );

  const events = await readServiceEvents(response, serviceAbort);

  return {
    cached: false,
    contentHash: source.hash,
    events: finishGeneration({ request, contentHash: source.hash, config, events })
  };
}
