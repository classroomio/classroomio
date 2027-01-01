import { AppError, ErrorCodes } from '@cio/utils/errors';

export const LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS = 30_000;
export const LESSON_VIDEO_STREAM_IDLE_TIMEOUT_MS = 90_000;
/** How long one generation may take in all, however busy its stream is. */
export const LESSON_VIDEO_GENERATION_TIMEOUT_MS = 5 * 60_000;
/** A request that adds a voice refreshes its claim, so only one that died leaves a claim older than the timeout. */
export const LESSON_VIDEO_VOICE_CLAIM_REFRESH_MS = 60_000;
export const LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS = 5 * LESSON_VIDEO_VOICE_CLAIM_REFRESH_MS;
/** Publishing, unpublishing or deleting makes at most two calls to the service, so only a request that died leaves an older claim. */
export const LESSON_VIDEO_CHANGE_CLAIM_TIMEOUT_MS = 3 * LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS;
export const LESSON_VIDEO_FOLLOW_UP_TIMEOUT_MS = 90_000;
/** How long opening a lesson may wait for its videos before it is shown without them. */
export const LESSON_VIDEO_LESSON_WAIT_MS = 5_000;

const VOICE_UNITS_VARIABLE = 'LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS';

/** A receipt is clamped before it is metered, so a compromised service cannot drain an org's credits. */
export const LESSON_VIDEO_MAX_METERED_TOKENS = 200_000;
export const LESSON_VIDEO_MAX_METERED_TTS_CHARACTERS = 24_000;

/** What a new video is expected to use, rounded up from videos made so far. Its narration grows with the text, up to a limit. */
export const LESSON_VIDEO_EXPECTED_TOKENS = 10_000;
export const LESSON_VIDEO_EXPECTED_NARRATION = { least: 300, most: 2_000 };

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

/**
 * Whether this instance may delete videos in the service along with their lessons. Only the one that owns the service's
 * videos may: a copy of its database would delete them too. A Railway preview copies the variables of the environment
 * it was made from, so on Railway the setting counts only in `production`.
 */
export function isDeletionWithLessonOn(): boolean {
  const railwayEnvironment = readEnv('RAILWAY_ENVIRONMENT_NAME');
  const isCopy = railwayEnvironment !== '' && railwayEnvironment !== 'production';

  return readEnv('LESSON_VIDEO_DELETE_WITH_LESSON') === 'true' && !isCopy;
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

/** Cost units for 1,000 voiced characters. There is no default: logs and throws a 501 when it is not set. */
export function requireVoiceUnitsPerThousandCharacters(): number {
  const units = Number(readEnv(VOICE_UNITS_VARIABLE));
  if (Number.isFinite(units) && units > 0) return units;

  console.error(
    `lesson-video: ${VOICE_UNITS_VARIABLE} is not a positive number; no video is made or charged without it`
  );

  throw new AppError('Video Maker is not available on this instance.', ErrorCodes.LESSON_VIDEO_UNAVAILABLE, 501);
}

function readLimit(name: string, fallback: number): number {
  const raw = readEnv(name);
  const value = Number(raw);

  return raw && Number.isInteger(value) && value >= 0 ? value : fallback;
}

export interface LessonVideoQuestionLimits {
  answers: number;
  /** Questions the lesson does not answer. They use none of the answers. */
  unanswered: number;
  videos: number;
}

/** What a student can use in a calendar month (UTC). */
export function getLessonVideoStudentLimits(): LessonVideoQuestionLimits {
  return {
    answers: readLimit('LESSON_VIDEO_STUDENT_MONTHLY_ANSWERS', 40),
    unanswered: readLimit('LESSON_VIDEO_STUDENT_MONTHLY_UNANSWERED', 40),
    videos: readLimit('LESSON_VIDEO_STUDENT_MONTHLY_FOLLOW_UPS', 5)
  };
}

/** What the environment allows an account in a calendar month (UTC), or `fallback` where it says nothing. */
export function getLessonVideoAccountLimits(fallback: LessonVideoQuestionLimits): LessonVideoQuestionLimits {
  return {
    answers: readLimit('LESSON_VIDEO_ORGANIZATION_MONTHLY_ANSWERS', fallback.answers),
    unanswered: readLimit('LESSON_VIDEO_ORGANIZATION_MONTHLY_UNANSWERED', fallback.unanswered),
    videos: readLimit('LESSON_VIDEO_ORGANIZATION_MONTHLY_FOLLOW_UPS', fallback.videos)
  };
}
