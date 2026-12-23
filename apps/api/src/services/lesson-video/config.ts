import { AppError, ErrorCodes } from '@cio/utils/errors';

export const LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS = 30_000;
export const LESSON_VIDEO_STREAM_IDLE_TIMEOUT_MS = 90_000;
export const LESSON_VIDEO_FOLLOW_UP_TIMEOUT_MS = 90_000;

/** Voice narration is charged at 24 cost units per character, so this many per 1,000 characters. */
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
    throw new AppError('Video Maker is not available on this instance.', ErrorCodes.LESSON_VIDEO_UNAVAILABLE, 501);
  }

  return config;
}

function readLimit(name: string, fallback: number): number {
  const raw = readEnv(name);
  const value = Number(raw);

  return raw && Number.isInteger(value) && value >= 0 ? value : fallback;
}

export interface LessonVideoQuestionLimits {
  answers: { student: number; organization: number };
  /** Questions the lesson does not answer. They use none of the answers. */
  unanswered: { student: number; organization: number };
  videos: { student: number; organization: number };
}

/** What a student and an organization can use in a calendar month (UTC). */
export function getLessonVideoQuestionLimits(): LessonVideoQuestionLimits {
  return {
    answers: {
      student: readLimit('LESSON_VIDEO_STUDENT_MONTHLY_ANSWERS', 40),
      organization: readLimit('LESSON_VIDEO_ORGANIZATION_MONTHLY_ANSWERS', 4_000)
    },
    unanswered: {
      student: readLimit('LESSON_VIDEO_STUDENT_MONTHLY_UNANSWERED', 40),
      organization: readLimit('LESSON_VIDEO_ORGANIZATION_MONTHLY_UNANSWERED', 4_000)
    },
    videos: {
      student: readLimit('LESSON_VIDEO_STUDENT_MONTHLY_FOLLOW_UPS', 5),
      organization: readLimit('LESSON_VIDEO_ORGANIZATION_MONTHLY_FOLLOW_UPS', 500)
    }
  };
}

export function getTtsUnitsPerThousandChars(): number {
  return Number(readEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS')) || DEFAULT_TTS_UNITS_PER_1K_CHARS;
}
