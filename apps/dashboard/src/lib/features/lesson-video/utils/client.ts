import { getRequestBaseUrl } from '$lib/utils/services/api';
import { t } from '$lib/utils/functions/translations';

import { createLessonVideoSseParser } from './sse';
import type { LessonVideo, LessonVideoEvent, LessonVideoTheme } from './types';

export type LessonVideoRead =
  | { state: 'unconfigured' }
  | { state: 'missing'; playerOrigin: string }
  | { state: 'ready'; video: LessonVideo }
  | { state: 'unavailable'; error: string };

export type LessonVideoGenerate = { ok: true } | { ok: false; error: string; code?: string };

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

/** Saves the configuration ClassroomIO owns on the lesson's video pointer. */
export async function saveLessonVideoSettings(
  courseId: string,
  lessonId: string,
  settings: { theme?: LessonVideoTheme; voice?: boolean },
  language = 'en'
): Promise<{ ok: true } | { ok: false; error: string }> {
  const base = getRequestBaseUrl();
  const query = new URLSearchParams({ language }).toString();

  try {
    const response = await fetch(
      `${base}/course/${encodeURIComponent(courseId)}/lesson/${encodeURIComponent(lessonId)}/explain-video/settings?${query}`,
      {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(settings)
      }
    );

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      return { ok: false, error: payload?.error ?? t.get('lesson_video.state.error') };
    }

    return { ok: true };
  } catch (error) {
    console.error('lesson-video: saving the settings failed', error);

    return { ok: false, error: t.get('lesson_video.state.error') };
  }
}

/**
 * Places the published video in the lesson as a block the teacher can move. A lesson holds one
 * block per video, so asking again reports the block it already has instead of stacking copies.
 */
export async function attachLessonVideoToLesson(
  courseId: string,
  lessonId: string,
  language = 'en'
): Promise<{ ok: true; created: boolean } | { ok: false; error: string }> {
  const base = getRequestBaseUrl();
  const query = new URLSearchParams({ language }).toString();

  try {
    const response = await fetch(
      `${base}/course/${encodeURIComponent(courseId)}/lesson/${encodeURIComponent(lessonId)}/explain-video/attach?${query}`,
      { method: 'POST', credentials: 'include', headers: { accept: 'application/json' } }
    );

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      return { ok: false, error: payload?.error ?? t.get('lesson_video.state.error') };
    }

    const payload = (await response.json().catch(() => null)) as { data?: { created?: boolean } } | null;

    return { ok: true, created: payload?.data?.created ?? true };
  } catch (error) {
    console.error('lesson-video: attaching the video to the lesson failed', error);

    return { ok: false, error: t.get('lesson_video.state.error') };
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
    theme?: LessonVideoTheme;
    voice?: boolean;
    language?: string;
    force?: boolean;
    /** Names one regeneration attempt, so the service starts a new video and a retry reaches the same one. */
    regenerationKey?: string;
    signal?: AbortSignal;
    onEvent?: (event: LessonVideoEvent) => void;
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
        voice: options.voice,
        force: options.force ?? false,
        regenerationKey: options.regenerationKey
      }),
      signal: options.signal
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string; code?: string } | null;

      return {
        ok: false,
        code: payload?.code,
        error:
          payload?.code === 'TOKEN_LIMIT_REACHED'
            ? t.get('lesson_video.state.out_of_credits')
            : payload?.code === 'IDEMPOTENCY_CONFLICT'
              ? t.get('lesson_video.state.conflict')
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

      options.onEvent?.(event);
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

export type LessonVideoEditToken = { token: string; expiresAt: string | null };

/**
 * Asks our API for the short-lived token the studio writes with. Without one the studio can still
 * play a video, it just cannot save a narration edit or an assistant change.
 */
export async function fetchLessonVideoEditToken(
  courseId: string,
  lessonId: string,
  language = 'en'
): Promise<LessonVideoEditToken | null> {
  const base = getRequestBaseUrl();
  const query = new URLSearchParams({ language }).toString();

  try {
    const response = await fetch(
      `${base}/course/${encodeURIComponent(courseId)}/lesson/${encodeURIComponent(lessonId)}/explain-video/edit-token?${query}`,
      { method: 'POST', credentials: 'include', headers: { accept: 'application/json' } }
    );

    if (!response.ok) return null;

    const payload = (await response.json()) as { data: LessonVideoEditToken };

    return payload.data;
  } catch (error) {
    console.error('lesson-video: asking for an edit token failed', error);

    return null;
  }
}

/** Publishes or hides the lesson's video. Both call our API, which calls the service. */
export async function setLessonVideoPublished(
  courseId: string,
  lessonId: string,
  action: 'approve' | 'unpublish',
  language = 'en'
): Promise<{ ok: true; status: LessonVideoStatus; token: string } | { ok: false; error: string }> {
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

    const payload = (await response.json()) as { data: { status: LessonVideoStatus; playback: { token: string } } };

    return { ok: true, status: payload.data.status, token: payload.data.playback.token };
  } catch (error) {
    console.error('lesson-video: publish failed', error);

    return { ok: false, error: t.get('lesson_video.state.error') };
  }
}
