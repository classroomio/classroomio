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

/**
 * Sends events as they come. Reads them to the end also when the browser has gone, so a video or voice that was paid for
 * is still saved and charged.
 */
export function sseResponse(events: AsyncIterable<LessonVideoStreamEvent>) {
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
