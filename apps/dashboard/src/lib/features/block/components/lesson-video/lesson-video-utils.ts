export interface LessonVideoBlockPlayback {
  token: string;
  playerUrl: string;
  expiresAt: string;
}

export interface LessonVideoBlockMedia {
  playerOrigin?: string;
  theme?: string;
  voice?: boolean;
  status?: 'draft' | 'published';
  createdAt?: string;
  playback?: LessonVideoBlockPlayback;
}

/**
 * The API adds a short-lived playback token to a lesson-video block on every read, like signed
 * media URLs; the stored block itself only names its language.
 */
export function lessonVideoBlockMedia(data: Record<string, unknown>): LessonVideoBlockMedia {
  const playerOrigin = typeof data.playerOrigin === 'string' ? data.playerOrigin : undefined;
  const theme = typeof data.theme === 'string' ? data.theme : undefined;
  const voice = typeof data.voice === 'boolean' ? data.voice : undefined;
  const status = data.status === 'draft' || data.status === 'published' ? data.status : undefined;
  const createdAt = typeof data.createdAt === 'string' ? data.createdAt : undefined;
  const playback = data.playback as LessonVideoBlockPlayback | undefined;

  return { playerOrigin, theme, voice, status, createdAt, playback: playback?.token ? playback : undefined };
}
