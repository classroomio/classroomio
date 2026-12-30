import { AppError, ErrorCodes } from '@cio/utils/errors';

import {
  LESSON_VIDEO_FOLLOW_UP_TIMEOUT_MS,
  LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS,
  type LessonVideoServiceConfig
} from './config';

export type LessonVideoEventName = 'op' | 'clip' | 'done' | 'error';

export type LessonVideoEvent = {
  event: LessonVideoEventName;
  data: Record<string, unknown>;
};

export type ServiceReceiptPayload = {
  v: number;
  videoId: string;
  organizationId: string;
  lessonId: string;
  generatedAt: string;
  llm: { provider: string; model: string; promptTokens: number; completionTokens: number };
  tts: { provider: string | null; model: string | null; characters: number };
};

export type ServiceReceipt = {
  receipt: ServiceReceiptPayload;
  signature: string;
};

export type ServicePlayback = {
  token: string;
  playerUrl: string;
  expiresAt: string;
  title?: string | null;
  posterUrl?: string | null;
  durationMs?: number | null;
  /** `browser` when the video has no studio voice. Absent from an older service. */
  voice?: 'cloud' | 'browser';
};

/** Limits the service keeps with a video for good. A video without them has none. */
export interface ServiceVideoLimits {
  maxNarrationCharacters: number;
  maxEditCharacters: number;
}

export type ServiceEditToken = {
  token: string;
  expiresAt?: string;
};

type ServiceErrorBody = { error?: { code?: string; message?: string } };

const SERVICE_VIDEO_NOT_FOUND = 'VIDEO_NOT_FOUND';

/**
 * The service has no video under that id, so the pointer outlived it. A lesson in that state has
 * no video, not an outage: the teacher is offered a generation instead of a retry that cannot work.
 */
export function isServiceVideoMissing(error: unknown): boolean {
  return error instanceof AppError && error.code === SERVICE_VIDEO_NOT_FOUND;
}

const SERVICE_NOTHING_PUBLISHED = 'NOTHING_PUBLISHED';

/** The service has the video but does not serve it to students. */
export function isServiceVideoUnpublished(error: unknown): boolean {
  return error instanceof AppError && error.code === SERVICE_NOTHING_PUBLISHED;
}

/** The error does not come from the service itself, which may still carry out what it was asked for. */
export function isServiceOutcomeUnknown(error: unknown): boolean {
  return error instanceof AppError && error.code === ErrorCodes.LESSON_VIDEO_SERVICE_ERROR;
}

/** A refused key or an unfinished video is the caller's conflict, not a bad gateway, so it keeps that status. */
const SERVICE_CONFLICTS = ['IDEMPOTENCY_CONFLICT', 'VIDEO_UNFINISHED'];

function serviceError(body: ServiceErrorBody | null, fallback: string): AppError {
  const serviceCode = body?.error?.code;
  const message = body?.error?.message || fallback;

  if (serviceCode && SERVICE_CONFLICTS.includes(serviceCode)) return new AppError(message, serviceCode, 409);
  if (serviceCode) return new AppError(message, serviceCode, 502);

  return new AppError(message, ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 502);
}

async function serviceRequest(
  config: LessonVideoServiceConfig,
  path: string,
  init: RequestInit,
  signal?: AbortSignal,
  timeout = AbortSignal.timeout(LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS)
): Promise<Response> {
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let response: Response;

  try {
    response = await fetch(`${config.serviceUrl}${path}`, {
      ...init,
      signal: combined,
      headers: {
        Authorization: `Bearer ${config.serviceKey}`,
        ...(init.headers ?? {})
      }
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError' && signal?.aborted) throw error;

    throw new AppError('The lesson video service is unreachable', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 503);
  }

  return response;
}

async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const body = (await response.json().catch(() => null)) as (T & ServiceErrorBody) | null;

  if (!response.ok) throw serviceError(body, fallback);

  if (!body) throw new AppError(fallback, ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 502);

  return body;
}

/**
 * Opens an event stream. The call timeout covers only the opening, or a refusal to its end: the caller limits how long the
 * open stream may stay silent.
 */
async function openStream(
  config: LessonVideoServiceConfig,
  path: string,
  input: { body: unknown; headers?: Record<string, string>; signal: AbortSignal; fallback: string }
): Promise<Response> {
  const opening = new AbortController();
  const openingTimer = setTimeout(() => opening.abort(), LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS);

  try {
    const response = await serviceRequest(
      config,
      path,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...input.headers },
        body: JSON.stringify(input.body)
      },
      input.signal,
      opening.signal
    );

    if (!response.ok) {
      const errorBody = (await response.json().catch(() => null)) as ServiceErrorBody | null;
      throw serviceError(errorBody, input.fallback);
    }

    if (!response.body) {
      throw new AppError('The lesson video service sent no stream', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 502);
    }

    return response;
  } finally {
    clearTimeout(openingTimer);
  }
}

const VIDEO_LIMITS_CAPABILITY = 'video-limits';

/** Whether the service keeps to the limits of a video. An older one ignores them and says nothing about it. */
export async function supportsVideoLimits(config: LessonVideoServiceConfig): Promise<boolean> {
  const response = await serviceRequest(config, '/healthz', { method: 'GET' });
  const health = (await response.json().catch(() => null)) as { capabilities?: unknown } | null;

  return Array.isArray(health?.capabilities) && health.capabilities.includes(VIDEO_LIMITS_CAPABILITY);
}

/**
 * Opens the generation stream. Each closed SSE frame is relayed to the browser as it
 * arrives, so the board can start drawing before the rest of the video exists.
 */
export async function startGeneration(
  config: LessonVideoServiceConfig,
  body: {
    organizationId: string;
    courseId: string;
    lessonId: string;
    courseTitle: string;
    lessonTitle: string;
    text: string;
    language: string;
    /** Absent when nobody chose one. The service then picks it and says so in `playback.theme`. */
    theme?: string;
    /** `cloud` narrates with the service's voice; `browser` leaves narration to the player. */
    voice: 'cloud' | 'browser';
    contentHash: string;
    force: boolean;
    limits?: ServiceVideoLimits;
  },
  signal: AbortSignal,
  /** Names a regeneration attempt, so the service starts a new one instead of replaying this text's video. */
  idempotencyKey?: string
): Promise<Response> {
  const { limits, ...video } = body;

  return openStream(config, '/v1/generations', {
    body: { ...video, ...limits },
    headers: { 'Idempotency-Key': idempotencyKey ?? body.contentHash },
    signal,
    fallback: 'The lesson video service could not start a generation'
  });
}

/** Asks for the studio voice of a stored video. It is made once; asking again replays the video with its receipt. */
export async function startStudioVoice(
  config: LessonVideoServiceConfig,
  input: { videoId: string; organizationId: string; lessonId: string },
  signal: AbortSignal
): Promise<Response> {
  return openStream(config, `/v1/videos/${encodeURIComponent(input.videoId)}/voice`, {
    body: { organizationId: input.organizationId, lessonId: input.lessonId },
    signal,
    fallback: 'The lesson video service could not add the studio voice'
  });
}

export async function createPlayback(
  config: LessonVideoServiceConfig,
  input: { videoId: string; organizationId: string; lessonId: string; viewer: 'team' | 'student'; theme?: string },
  signal?: AbortSignal
): Promise<ServicePlayback> {
  const response = await serviceRequest(
    config,
    `/v1/videos/${encodeURIComponent(input.videoId)}/playback`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organizationId: input.organizationId,
        lessonId: input.lessonId,
        viewer: input.viewer,
        theme: input.theme
      })
    },
    signal
  );

  return readJson<ServicePlayback>(response, 'The lesson video service could not issue a playback token');
}

/** How many characters the voice of a stored video speaks, or null when an older service does not tell the script. */
export async function getNarrationLength(config: LessonVideoServiceConfig, videoId: string): Promise<number | null> {
  const response = await serviceRequest(config, `/v1/videos/${encodeURIComponent(videoId)}`, { method: 'GET' });
  const { script } = await readJson<{ script?: { t: string; text?: string }[] }>(
    response,
    'The lesson video service could not read the video'
  );
  if (!Array.isArray(script)) return null;

  return script.reduce((total, line) => total + (line.t === 'say' ? (line.text?.length ?? 0) : 0), 0);
}

/** The version of a stored video. It changes with every edit. */
export async function getVideoVersion(config: LessonVideoServiceConfig, videoId: string): Promise<string> {
  const response = await serviceRequest(config, `/v1/videos/${encodeURIComponent(videoId)}`, { method: 'GET' });
  const { version } = await readJson<{ version: string }>(
    response,
    'The lesson video service could not read the video'
  );

  return version;
}

export interface ServiceCopy {
  videoId: string;
  version: string;
  title: string | null;
}

/** Gives `targetId` its own copy of a video. The service makes nothing for it, so there is no receipt. */
export async function copyVideo(
  config: LessonVideoServiceConfig,
  input: { videoId: string; organizationId: string; lessonId: string; targetId: string }
): Promise<ServiceCopy> {
  const { videoId, ...body } = input;
  const response = await serviceRequest(config, `/v1/videos/${encodeURIComponent(videoId)}/copies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  return readJson<ServiceCopy>(response, 'The lesson video service could not copy the video');
}

interface QuestionScope {
  videoId: string;
  organizationId: string;
  lessonId: string;
}

async function postAboutVideo<T>(
  config: LessonVideoServiceConfig,
  { videoId, ...scope }: QuestionScope,
  path: 'suggestions' | 'questions' | 'follow-ups',
  body: Record<string, unknown>,
  timeout?: AbortSignal
): Promise<T> {
  const response = await serviceRequest(
    config,
    `/v1/videos/${encodeURIComponent(videoId)}/${path}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...scope, ...body })
    },
    undefined,
    timeout
  );

  return readJson<T>(response, 'The lesson video service could not answer');
}

export interface ServiceSceneQuestions {
  index: number;
  title: string;
  questions: string[];
}

export interface ServiceAnswer {
  answerId: string;
  outcome: 'answered' | 'not_in_lesson' | 'off_topic';
  answer: string | null;
  isPartial: boolean;
  quote: string | null;
  /** False when the lesson has no further fact for a follow-up video to tell. */
  canExplain: boolean;
}

export interface ServiceFollowUp {
  videoId: string;
  durationMs: number;
  playback: ServicePlayback;
}

export async function suggestQuestions(
  config: LessonVideoServiceConfig,
  scope: QuestionScope
): Promise<{ scenes: ServiceSceneQuestions[] }> {
  return postAboutVideo(config, scope, 'suggestions', {});
}

export async function answerQuestion(
  config: LessonVideoServiceConfig,
  scope: QuestionScope,
  body: { question: string; sceneIndex: number; segmentIndex: number }
): Promise<ServiceAnswer> {
  return postAboutVideo(config, scope, 'questions', body);
}

export async function createFollowUp(
  config: LessonVideoServiceConfig,
  scope: QuestionScope,
  answerId: string
): Promise<ServiceFollowUp> {
  return postAboutVideo(
    config,
    scope,
    'follow-ups',
    { answerId },
    AbortSignal.timeout(LESSON_VIDEO_FOLLOW_UP_TIMEOUT_MS)
  );
}

export async function createEditToken(
  config: LessonVideoServiceConfig,
  input: { videoId: string },
  signal?: AbortSignal
): Promise<ServiceEditToken> {
  const response = await serviceRequest(
    config,
    `/v1/videos/${encodeURIComponent(input.videoId)}/edit-token`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
    signal
  );

  return readJson<ServiceEditToken>(response, 'The lesson video service could not issue an edit token');
}

/** Lets the service ignore a change that arrives after a newer one. An older service does not read it. */
function changeHeaders(change: number): Record<string, string> {
  return { 'X-Change-Number': String(change) };
}

export async function publishVideo(
  config: LessonVideoServiceConfig,
  videoId: string,
  change: number
): Promise<{ videoId: string; status: string }> {
  const response = await serviceRequest(config, `/v1/videos/${encodeURIComponent(videoId)}/publish`, {
    method: 'POST',
    headers: changeHeaders(change)
  });

  return readJson<{ videoId: string; status: string }>(
    response,
    'The lesson video service could not publish the video'
  );
}

export async function unpublishVideo(
  config: LessonVideoServiceConfig,
  videoId: string,
  change: number
): Promise<{ videoId: string; status: string }> {
  const response = await serviceRequest(config, `/v1/videos/${encodeURIComponent(videoId)}/unpublish`, {
    method: 'POST',
    headers: changeHeaders(change)
  });

  return readJson<{ videoId: string; status: string }>(
    response,
    'The lesson video service could not unpublish the video'
  );
}

export async function deleteVideo(config: LessonVideoServiceConfig, videoId: string, change: number): Promise<void> {
  const response = await serviceRequest(config, `/v1/videos/${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
    headers: changeHeaders(change)
  });

  if (!response.ok && response.status !== 404) {
    const errorBody = (await response.json().catch(() => null)) as ServiceErrorBody | null;
    throw serviceError(errorBody, 'The lesson video service could not delete the video');
  }
}

/** Removes every video of a lesson, follow-ups included, and ends the addresses students were given for them. */
export async function deleteLessonVideos(
  config: LessonVideoServiceConfig,
  lesson: { organizationId: string; lessonId: string }
): Promise<void> {
  const response = await serviceRequest(config, '/v1/references', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lesson)
  });

  await readJson(response, "The lesson video service could not delete the lesson's videos");
}
