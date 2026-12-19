import { get } from 'svelte/store';

import { currentOrg } from '$lib/utils/store/org';
import { getRequestBaseUrl } from '$lib/utils/services/api';
import { t } from '$lib/utils/functions/translations';

import { createLessonVideoSseParser } from '../utils/sse';
import type { LessonVideo, LessonVideoEvent, LessonVideoStatus, LessonVideoTheme } from '../utils/types';

type GenerateOptions = {
  language?: string;
  theme: LessonVideoTheme;
  force?: boolean;
  onEvent: (event: LessonVideoEvent) => void;
};

function videoUrl(courseId: string, lessonId: string, language: string): string {
  const base = getRequestBaseUrl();
  const query = new URLSearchParams({ language }).toString();

  return `${base}/course/${encodeURIComponent(courseId)}/lesson/${encodeURIComponent(lessonId)}/explain-video?${query}`;
}

/**
 * Talks to our own API, never to the video service: the session authorizes the request, the
 * server relays the service's events and mints the playback token. This class decides only
 * whether the feature is on and whether a video exists.
 */
class LessonVideoApi {
  video = $state<LessonVideo | null>(null);
  status = $state<LessonVideoStatus>('loading');
  playerOrigin = $state('');
  error = $state('');
  isGenerating = $state(false);

  #generation: AbortController | null = null;

  get isConfigured(): boolean {
    return this.status !== 'unconfigured';
  }

  async load(courseId: string, lessonId: string, language = 'en') {
    this.status = 'loading';
    this.error = '';

    try {
      const response = await fetch(videoUrl(courseId, lessonId, language), {
        credentials: 'include',
        headers: { accept: 'application/json', ...this.#orgHeader() }
      });

      if (response.status === 501) {
        this.status = 'unconfigured';
        return;
      }

      if (response.status === 404) {
        const payload = (await response.json().catch(() => null)) as { playerOrigin?: string } | null;

        this.video = null;
        this.playerOrigin = payload?.playerOrigin ?? this.playerOrigin;
        this.status = 'missing';
        return;
      }

      if (!response.ok) {
        this.status = 'unavailable';
        this.error = t.get('lesson_video.state.unavailable');
        return;
      }

      const payload = (await response.json()) as { data: LessonVideo };

      this.video = payload.data;
      this.playerOrigin = payload.data.playerOrigin;
      this.status = 'ready';
    } catch {
      this.status = 'unavailable';
      this.error = t.get('lesson_video.state.unavailable');
    }
  }

  async generate(courseId: string, lessonId: string, options: GenerateOptions) {
    this.#generation?.abort();
    this.#generation = new AbortController();
    this.isGenerating = true;
    this.error = '';

    try {
      const response = await fetch(videoUrl(courseId, lessonId, options.language ?? 'en'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...this.#orgHeader() },
        body: JSON.stringify({
          language: options.language ?? 'en',
          theme: options.theme,
          force: options.force ?? false
        }),
        signal: this.#generation.signal
      });

      if (response.status === 501) {
        this.status = 'unconfigured';
        return;
      }

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string; code?: string } | null;

        this.error =
          payload?.code === 'TOKEN_LIMIT_REACHED'
            ? t.get('lesson_video.state.out_of_credits')
            : (payload?.error ?? t.get('lesson_video.state.error'));
        this.status = 'unavailable';
        return;
      }

      if (!response.body) {
        this.status = 'unavailable';
        this.error = t.get('lesson_video.state.error');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = createLessonVideoSseParser((event) => {
        if (event.event === 'error') {
          this.error = String(event.data.message ?? t.get('lesson_video.state.error'));
          this.status = 'unavailable';
          return;
        }

        if (event.event === 'done') this.status = 'ready';

        options.onEvent(event);
      });

      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;

        parser.push(decoder.decode(chunk.value, { stream: true }));
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;

      this.status = 'unavailable';
      this.error = t.get('lesson_video.state.error');
    } finally {
      this.isGenerating = false;
    }
  }

  cancelGeneration() {
    this.#generation?.abort();
    this.#generation = null;
    this.isGenerating = false;
  }

  #orgHeader(): Record<string, string> {
    const orgId = get(currentOrg)?.id;

    return orgId ? { 'cio-org-id': orgId } : {};
  }
}

export const lessonVideoApi = new LessonVideoApi();
