import { getRequestBaseUrl } from '$lib/utils/services/api';
import { t } from '$lib/utils/functions/translations';

import { createLessonVideoSseParser } from './sse';
import type { LessonVideo, LessonVideoEvent, LessonVideoTheme } from './types';

export type LessonVideoRead =
  | { state: 'unconfigured' }
  | { state: 'missing'; playerOrigin: string }
  | { state: 'ready'; video: LessonVideo }
  | { state: 'unavailable'; error: string };

export type LessonVideoGenerate = { ok: true } | { ok: false; error: string };

function videoUrl(courseId: string, lessonId: string, language: string): string {
  const base = getRequestBaseUrl();
  const query = new URLSearchParams({ language }).toString();

  return `${base}/course/${encodeURIComponent(courseId)}/lesson/${encodeURIComponent(lessonId)}/explain-video?${query}`;
}

/**
 * Reads the video attached to a lesson. Generation, approval and deletion happen through the
 * same session API; the player, the script and the audio belong to the video service.
 */
export async function readLessonVideo(courseId: string, lessonId: string, language = 'en'): Promise<LessonVideoRead> {
  try {
    const response = await fetch(videoUrl(courseId, lessonId, language), {
      credentials: 'include',
      headers: { accept: 'application/json' }
    });

    if (response.status === 501) return { state: 'unconfigured' };

    if (response.status === 404) {
      const payload = (await response.json().catch(() => null)) as { playerOrigin?: string } | null;

      return { state: 'missing', playerOrigin: payload?.playerOrigin ?? '' };
    }

    if (!response.ok) return { state: 'unavailable', error: t.get('lesson_video.state.unavailable') };

    const payload = (await response.json()) as { data: LessonVideo };

    return { state: 'ready', video: payload.data };
  } catch (error) {
    console.error('lesson-video: read failed', error);

    return { state: 'unavailable', error: t.get('lesson_video.state.unavailable') };
  }
}

/**
 * Streams one generation, handing each `op`, `clip` and `done` event to the caller so the board
 * draws while the rest of the video is still being made.
 */
export async function generateLessonVideo(
  courseId: string,
  lessonId: string,
  options: {
    theme: LessonVideoTheme;
    language?: string;
    force?: boolean;
    signal?: AbortSignal;
    onEvent: (event: LessonVideoEvent) => void;
  }
): Promise<LessonVideoGenerate> {
  try {
    const response = await fetch(videoUrl(courseId, lessonId, options.language ?? 'en'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({
        language: options.language ?? 'en',
        theme: options.theme,
        force: options.force ?? false
      }),
      signal: options.signal
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string; code?: string } | null;

      return {
        ok: false,
        error:
          payload?.code === 'TOKEN_LIMIT_REACHED'
            ? t.get('lesson_video.state.out_of_credits')
            : (payload?.error ?? t.get('lesson_video.state.error'))
      };
    }

    if (!response.body) return { ok: false, error: t.get('lesson_video.state.error') };

    let failure = '';

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createLessonVideoSseParser((event) => {
      if (event.event === 'error') {
        failure = String(event.data.message ?? t.get('lesson_video.state.error'));
        return;
      }

      options.onEvent(event);
    });

    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;

      parser.push(decoder.decode(chunk.value, { stream: true }));
    }

    return failure ? { ok: false, error: failure } : { ok: true };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return { ok: false, error: '' };

    console.error('lesson-video: generation failed', error);

    return { ok: false, error: t.get('lesson_video.state.error') };
  }
}

export type LessonVideoStatus = 'draft' | 'published';

/** Publishes or hides the lesson's video. Both call our API, which calls the service. */
export async function setLessonVideoPublished(
  courseId: string,
  lessonId: string,
  action: 'approve' | 'unpublish',
  language = 'en'
): Promise<{ ok: true; status: LessonVideoStatus } | { ok: false; error: string }> {
  const base = getRequestBaseUrl();
  const query = new URLSearchParams({ language }).toString();

  try {
    const response = await fetch(
      `${base}/course/${encodeURIComponent(courseId)}/lesson/${encodeURIComponent(lessonId)}/explain-video/${action}?${query}`,
      { method: 'POST', credentials: 'include', headers: { accept: 'application/json' } }
    );

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      return { ok: false, error: payload?.error ?? t.get('lesson_video.state.error') };
    }

    const payload = (await response.json()) as { data: { status: LessonVideoStatus } };

    return { ok: true, status: payload.data.status };
  } catch (error) {
    console.error('lesson-video: publish failed', error);

    return { ok: false, error: t.get('lesson_video.state.error') };
  }
}
