import type { LessonVideoShown } from '$features/lesson-video/utils/types';

export interface LessonVideoBlockPlayback {
  token: string;
  playerUrl: string;
  expiresAt: string;
  title?: string | null;
  posterUrl?: string | null;
  durationMs?: number | null;
}

export interface LessonVideoBlockMedia {
  videoId?: string;
  playerOrigin?: string;
  theme?: string;
  voice?: boolean;
  status?: 'draft' | 'published';
  createdAt?: string;
  playback?: LessonVideoBlockPlayback;
}

/**
 * Moves every block that shows this video to its new state, so none jumps to a newer draft. Returns false
 * when the blocks have to be loaded again: none shows it, or one has nothing to play it with yet.
 */
export function applyShownVideo(blocks: { data: object }[], shown: LessonVideoShown): boolean {
  const showing = blocks.filter(({ data }) => (data as LessonVideoBlockMedia).videoId === shown.videoId);

  const isPlayable = showing.every(({ data }) => (data as LessonVideoBlockMedia).playback);
  if (!isPlayable) return false;

  for (const block of showing) {
    const { playback } = block.data as LessonVideoBlockMedia;
    block.data = { ...block.data, status: shown.status, playback: { ...playback, token: shown.token } };
  }

  return showing.length > 0;
}

/**
 * The API adds a short-lived playback token to a lesson-video block on every read, like signed
 * media URLs; the stored block itself only names its language.
 */
export function lessonVideoBlockMedia(data: Record<string, unknown>): LessonVideoBlockMedia {
  const videoId = typeof data.videoId === 'string' ? data.videoId : undefined;
  const playerOrigin = typeof data.playerOrigin === 'string' ? data.playerOrigin : undefined;
  const theme = typeof data.theme === 'string' ? data.theme : undefined;
  const voice = typeof data.voice === 'boolean' ? data.voice : undefined;
  const status = data.status === 'draft' || data.status === 'published' ? data.status : undefined;
  const createdAt = typeof data.createdAt === 'string' ? data.createdAt : undefined;
  const playback = data.playback as LessonVideoBlockPlayback | undefined;

  return { videoId, playerOrigin, theme, voice, status, createdAt, playback: playback?.token ? playback : undefined };
}
