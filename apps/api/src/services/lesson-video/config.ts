import { AppError, ErrorCodes } from '@cio/utils/errors';

/** Where the wire protocol a self-hoster must implement is documented. */
export const LESSON_VIDEO_PROTOCOL_PATH = '/api/lesson-video';

export const LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS = 30_000;
export const LESSON_VIDEO_STREAM_IDLE_TIMEOUT_MS = 90_000;

/**
 * Dollars per cost unit, from the credits system's baseline: one unit is about $0.0000005,
 * because the allowance models a blended Gemini 3.1 Flash-Lite token at $0.50 per 1M. The
 * service bills cloud TTS per character, so 24 units per character is $12 per 1M characters.
 */
const DEFAULT_TTS_UNITS_PER_1K_CHARS = 24_000;

/** A receipt is clamped before it is metered, so a compromised service cannot drain an org's credits. */
export const LESSON_VIDEO_MAX_METERED_TOKENS = 200_000;
export const LESSON_VIDEO_MAX_METERED_TTS_CHARACTERS = 24_000;

export interface LessonVideoServiceConfig {
  serviceUrl: string;
  serviceKey: string;
  playerOrigin: string;
}

function readEnv(name: string): string {
  return (process.env[name] ?? '').trim();
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/** The service is off unless both the URL and the server-to-server key are set. */
export function getLessonVideoServiceConfig(): LessonVideoServiceConfig | null {
  const serviceUrl = trimTrailingSlash(readEnv('LESSON_VIDEO_SERVICE_URL'));
  const serviceKey = readEnv('LESSON_VIDEO_SERVICE_KEY');

  if (!serviceUrl || !serviceKey) return null;

  const playerOrigin = trimTrailingSlash(readEnv('LESSON_VIDEO_PLAYER_ORIGIN')) || serviceUrl;

  return { serviceUrl, serviceKey, playerOrigin };
}

export function isLessonVideoAvailable(): boolean {
  return getLessonVideoServiceConfig() !== null;
}

export function requireLessonVideoService(): LessonVideoServiceConfig {
  const config = getLessonVideoServiceConfig();

  if (!config) {
    throw new AppError(
      `Explain as video is not configured on this instance. Set LESSON_VIDEO_SERVICE_URL and LESSON_VIDEO_SERVICE_KEY to use your own service that implements the protocol at ${LESSON_VIDEO_PROTOCOL_PATH}.`,
      ErrorCodes.LESSON_VIDEO_UNAVAILABLE,
      501
    );
  }

  return config;
}

export function getTtsUnitsPerThousandChars(): number {
  return Number(readEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS')) || DEFAULT_TTS_UNITS_PER_1K_CHARS;
}
