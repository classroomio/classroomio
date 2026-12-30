import { get } from 'svelte/store';

import { getRequestBaseUrl } from '$lib/utils/services/api';
import { currentOrg } from '$lib/utils/store/org';
import { t } from '$lib/utils/functions/translations';

import { createLessonVideoSseParser } from './sse';
import type { LessonVideo, LessonVideoEvent, LessonVideoMonth } from './types';

export type LessonVideoRead =
  | { state: 'unconfigured' }
  | {
      state: 'missing';
      playerOrigin: string;
      monthlyVideos?: LessonVideoMonth;
      textLength?: number;
      languagesBeingMade?: string[];
    }
  | { state: 'ready'; video: LessonVideo }
  | { state: 'unavailable'; error: string; videoId?: string | null; languagesBeingMade?: string[] };

export type LessonVideoGenerate = { ok: true } | { ok: false; error: string; code?: string };

/** A generation whose stream closed before its last event. The video may still have been made. */
export const LESSON_VIDEO_STREAM_ENDED = 'LESSON_VIDEO_STREAM_ENDED';

/** The errors that have their own text here, instead of the one the API sends. */
const ERROR_TEXT_KEYS: Record<string, string> = {
  TOKEN_LIMIT_REACHED: 'lesson_video.state.out_of_credits',
  EMAIL_NOT_VERIFIED: 'lesson_video.trial.verify_email',
  LESSON_VIDEO_TRIAL_UNAVAILABLE: 'lesson_video.trial.unavailable',
  IDEMPOTENCY_CONFLICT: 'lesson_video.state.conflict',
  LESSON_VIDEO_GENERATION_FAILED: 'lesson_video.state.error',
  LESSON_VIDEO_SERVICE_ERROR: 'lesson_video.state.error',
  LESSON_VIDEO_VOICE_FAILED: 'lesson_video.state.voice_failed',
  VIDEO_UNFINISHED: 'lesson_video.state.unfinished'
};

/** Why a studio voice is refused, which the teacher is told as it is. */
const VOICE_REFUSALS = ['TOKEN_LIMIT_REACHED', 'VIDEO_LIMIT_REACHED'];

function toFailure(payload: { error?: string; code?: string } | null): { ok: false; error: string; code?: string } {
  const textKey = ERROR_TEXT_KEYS[payload?.code ?? ''];

  return {
    ok: false,
    code: payload?.code,
    error: textKey ? t.get(textKey) : (payload?.error ?? t.get('lesson_video.state.error'))
  };
}

/** Hands each event of an open stream to the caller, and returns how the stream ended. */
async function readEventStream(
  response: Response,
  onEvent?: (event: LessonVideoEvent) => void
): Promise<LessonVideoGenerate> {
  if (!response.ok) return toFailure(await response.json().catch(() => null));
  if (!response.body) return toFailure(null);

  let result: LessonVideoGenerate = toFailure({ code: LESSON_VIDEO_STREAM_ENDED });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createLessonVideoSseParser((event) => {
    if (event.event === 'error') {
      const { message, code } = event.data as { message?: string; code?: string };
      result = toFailure({ error: message, code });
      return;
    }

    if (event.event === 'done') result = { ok: true };
    onEvent?.(event);
  });

  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;

      parser.push(decoder.decode(chunk.value, { stream: true }));
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;

    console.error('lesson-video: the stream broke off', error);
  }

  return result;
}

/** The address of a video. `courseId` is null for a media library video, whose entry `lessonId` then names. */
function videoUrl(
  courseId: string | null,
  lessonId: string,
  language: string,
  options: { videoId?: string; action?: string } = {}
): string {
  const { videoId, action } = options;
  const query = new URLSearchParams({ language, ...(videoId ? { videoId } : {}) }).toString();
  const owner = courseId
    ? `course/${encodeURIComponent(courseId)}/lesson/${encodeURIComponent(lessonId)}/explain-video`
    : `organization/library-video/${encodeURIComponent(lessonId)}`;

  return `${getRequestBaseUrl()}/${owner}${action ? `/${action}` : ''}?${query}`;
}

/** A media library video is read from the organization on screen. A lesson's organization comes from its course. */
function requestHeaders(courseId: string | null, headers: Record<string, string>): Record<string, string> {
  return courseId ? headers : { ...headers, 'cio-org-id': get(currentOrg).id };
}

/**
 * Reads one video of a lesson, or its newest when `videoId` is left out. A lesson without an English video
 * answers with its newest in another language. Generation, approval and deletion happen through the
 * same session API; the player, the script and the audio belong to the video service.
 */
export async function readLessonVideo(
  courseId: string | null,
  lessonId: string,
  language = 'en',
  videoId?: string
): Promise<LessonVideoRead> {
  try {
    const response = await fetch(videoUrl(courseId, lessonId, language, { videoId }), {
      credentials: 'include',
      headers: requestHeaders(courseId, { accept: 'application/json' })
    });

    if (response.status === 501) return { state: 'unconfigured' };

    if (response.status === 404) {
      const payload = (await response.json().catch(() => null)) as {
        playerOrigin?: string;
        monthlyVideos?: LessonVideoMonth;
        textLength?: number;
        languagesBeingMade?: string[];
      } | null;

      return {
        state: 'missing',
        playerOrigin: payload?.playerOrigin ?? '',
        monthlyVideos: payload?.monthlyVideos,
        textLength: payload?.textLength,
        languagesBeingMade: payload?.languagesBeingMade
      };
    }

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        videoId?: string | null;
        languagesBeingMade?: string[];
      } | null;

      return {
        state: 'unavailable',
        error: t.get('lesson_video.state.unavailable'),
        videoId: payload?.videoId,
        languagesBeingMade: payload?.languagesBeingMade
      };
    }

    const payload = (await response.json()) as { data: LessonVideo };

    return { state: 'ready', video: payload.data };
  } catch (error) {
    console.error('lesson-video: read failed', error);

    return { state: 'unavailable', error: t.get('lesson_video.state.unavailable') };
  }
}

/** Saves the configuration ClassroomIO owns on one video of the lesson, or its newest when `videoId` is left out. */
export async function saveLessonVideoSettings(
  courseId: string | null,
  lessonId: string,
  settings: { theme?: string; voice?: boolean },
  language = 'en',
  videoId?: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const response = await fetch(videoUrl(courseId, lessonId, language, { videoId, action: 'settings' }), {
      method: 'PATCH',
      credentials: 'include',
      headers: requestHeaders(courseId, { 'content-type': 'application/json', accept: 'application/json' }),
      body: JSON.stringify(settings)
    });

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
  courseId: string | null,
  lessonId: string,
  language = 'en'
): Promise<{ ok: true; created: boolean; isPublished: boolean } | { ok: false; error: string }> {
  try {
    const response = await fetch(videoUrl(courseId, lessonId, language, { action: 'attach' }), {
      method: 'POST',
      credentials: 'include',
      headers: requestHeaders(courseId, { accept: 'application/json' })
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      return { ok: false, error: payload?.error ?? t.get('lesson_video.state.error') };
    }

    const payload = (await response.json().catch(() => null)) as {
      data?: { created?: boolean; isPublished?: boolean };
    } | null;

    const { created = true, isPublished = false } = payload?.data ?? {};

    return { ok: true, created, isPublished };
  } catch (error) {
    console.error('lesson-video: attaching the video to the lesson failed', error);

    return { ok: false, error: t.get('lesson_video.state.error') };
  }
}

/** Adds one video of a lesson to the organization's media library. The same version is only added once. */
export async function addLessonVideoToLibrary(
  courseId: string,
  lessonId: string,
  language: string,
  videoId?: string
): Promise<{ ok: true; created: boolean; isPublished: boolean } | { ok: false; error: string }> {
  try {
    const response = await fetch(videoUrl(courseId, lessonId, language, { videoId, action: 'library' }), {
      method: 'POST',
      credentials: 'include',
      headers: requestHeaders(courseId, { accept: 'application/json' })
    });
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
      code?: string;
      data?: { created: boolean; isPublished: boolean };
    } | null;
    if (!response.ok) return toFailure(payload);

    const { created = true, isPublished = false } = payload?.data ?? {};

    return { ok: true, created, isPublished };
  } catch (error) {
    console.error('lesson-video: adding the video to the media library failed', error);

    return toFailure(null);
  }
}

/**
 * Streams one generation, handing each `op`, `clip` and `done` event to the caller so the board
 * draws while the rest of the video is still being made.
 */
export async function generateLessonVideo(
  courseId: string | null,
  lessonId: string,
  options: {
    theme?: string;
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
      headers: requestHeaders(courseId, { 'content-type': 'application/json', accept: 'text/event-stream' }),
      body: JSON.stringify({
        language: options.language ?? 'en',
        theme: options.theme,
        voice: options.voice,
        force: options.force ?? false,
        regenerationKey: options.regenerationKey
      }),
      signal: options.signal
    });

    return await readEventStream(response, options.onEvent);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return { ok: false, error: '' };

    console.error('lesson-video: generation failed', error);

    return { ok: false, error: t.get('lesson_video.state.error') };
  }
}

/**
 * Turns the studio voice on for one stored video. Our API has it made when the video has none, and answers with
 * the token that plays it. Without a voice the video keeps the browser's.
 */
export async function addLessonVideoStudioVoice(
  courseId: string | null,
  lessonId: string,
  language: string,
  videoId: string
): Promise<{ ok: true; token: string } | { ok: false; error: string; code?: string }> {
  let token = '';

  try {
    const response = await fetch(videoUrl(courseId, lessonId, language, { videoId, action: 'voice' }), {
      method: 'POST',
      credentials: 'include',
      headers: requestHeaders(courseId, { accept: 'text/event-stream' })
    });
    const result = await readEventStream(response, (event) => {
      const playback = event.data.playback as { token?: string } | undefined;
      if (event.event === 'done') token = playback?.token ?? '';
    });
    if (!result.ok && VOICE_REFUSALS.includes(result.code ?? '')) return result;
  } catch (error) {
    console.error('lesson-video: adding the studio voice failed', error);
  }

  return token ? { ok: true, token } : toFailure({ code: 'LESSON_VIDEO_VOICE_FAILED' });
}

export type LessonVideoStatus = 'draft' | 'published';

export type LessonVideoEditToken = { token: string; expiresAt: string | null };

/**
 * Asks our API for the short-lived token the studio writes to one video with. Without one the studio can still
 * play a video, it just cannot save a narration edit or an assistant change.
 */
export async function fetchLessonVideoEditToken(
  courseId: string | null,
  lessonId: string,
  language = 'en',
  videoId?: string
): Promise<LessonVideoEditToken | null> {
  try {
    const response = await fetch(videoUrl(courseId, lessonId, language, { videoId, action: 'edit-token' }), {
      method: 'POST',
      credentials: 'include',
      headers: requestHeaders(courseId, { accept: 'application/json' })
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as { data: LessonVideoEditToken };

    return payload.data;
  } catch (error) {
    console.error('lesson-video: asking for an edit token failed', error);

    return null;
  }
}

/** Publishes or hides one video of the lesson, or its newest when `videoId` is left out. */
export async function setLessonVideoPublished(
  courseId: string | null,
  lessonId: string,
  action: 'approve' | 'unpublish',
  language = 'en',
  videoId?: string
): Promise<{ ok: true; status: LessonVideoStatus; token: string } | { ok: false; error: string }> {
  try {
    const response = await fetch(videoUrl(courseId, lessonId, language, { videoId, action }), {
      method: 'POST',
      credentials: 'include',
      headers: requestHeaders(courseId, { accept: 'application/json' })
    });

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
