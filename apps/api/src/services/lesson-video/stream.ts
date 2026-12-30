import { AppError, ErrorCodes } from '@cio/utils/errors';

import type { LessonVideoStreamEvent } from './generate';
import { toSseFrame } from './sse';

export async function* singleEvent(event: LessonVideoStreamEvent) {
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

export function sseResponse(events: AsyncIterable<LessonVideoStreamEvent>, onCancel: () => void) {
  const encoder = new TextEncoder();
  let waiting: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      waiting = setInterval(() => controller.enqueue(encoder.encode(': waiting\n\n')), QUIET_STREAM_MS);

      try {
        for await (const event of events) {
          controller.enqueue(encoder.encode(toSseFrame(event.event, event.data)));
        }
      } catch (error) {
        const message = error instanceof AppError ? error.message : 'Lesson video generation failed';
        const code = error instanceof AppError ? error.code : ErrorCodes.LESSON_VIDEO_GENERATION_FAILED;
        controller.enqueue(encoder.encode(toSseFrame('error', { code, message })));
      } finally {
        clearInterval(waiting);
        controller.close();
      }
    },
    cancel() {
      clearInterval(waiting);
      onCancel();
    }
  });

  return new Response(stream, { status: 200, headers: STREAM_HEADERS });
}
