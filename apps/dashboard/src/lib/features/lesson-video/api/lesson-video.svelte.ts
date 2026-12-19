import { classroomio } from '$lib/utils/services/api';
import type {
  ExplainLessonVideoHandlers,
  LessonVideoClipEvent,
  LessonVideoLine,
  LessonVideoStartEvent,
  LessonVideoDoneEvent
} from '../utils/types';

function parseFrame(raw: string): { event: string; data: string } | null {
  let event = 'message';
  const dataLines: string[] = [];

  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
  }

  if (dataLines.length === 0) return null;

  return { event, data: dataLines.join('\n') };
}

/**
 * Streams the explainer script for a lesson.
 *
 * The request stays open while the server writes scenes: `onLine` fires per script
 * line, `onClip` per narration clip, and the first stroke can start before the run
 * finishes. A stored script replays through the same events at once.
 */
export class LessonVideoApi {
  async streamExplainVideo(
    courseId: string,
    lessonId: string,
    options: { language: string; force?: boolean },
    handlers: ExplainLessonVideoHandlers,
    signal?: AbortSignal
  ): Promise<void> {
    const response = await classroomio.course[':courseId'].lesson[':lessonId']['explain-video'].$post(
      {
        param: { courseId, lessonId },
        json: { language: options.language, force: options.force },
        headers: { Accept: 'text/event-stream' }
      },
      { init: { signal } }
    );

    if (!response.ok || !response.body) {
      const payload = (await response.json().catch(() => null)) as { error?: string; code?: string } | null;
      handlers.onError?.(payload?.error ?? 'Could not start the video', payload?.code ?? 'UNKNOWN');

      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const raw = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');

        const frame = parseFrame(raw);
        if (!frame) continue;

        try {
          const data = JSON.parse(frame.data);

          if (frame.event === 'start') handlers.onStart?.(data as LessonVideoStartEvent);
          else if (frame.event === 'line') handlers.onLine?.(data as LessonVideoLine);
          else if (frame.event === 'clip') handlers.onClip?.(data as LessonVideoClipEvent);
          else if (frame.event === 'done') handlers.onDone?.(data as LessonVideoDoneEvent);
          else if (frame.event === 'error') handlers.onError?.(data.message, data.code);
        } catch {
          // A malformed frame is dropped; the stream keeps going.
        }
      }
    }
  }

  async getSavedVideo(courseId: string, lessonId: string, language: string) {
    const response = await classroomio.course[':courseId'].lesson[':lessonId']['explain-video'].$get({
      param: { courseId, lessonId },
      query: { language }
    });

    return response;
  }
}
