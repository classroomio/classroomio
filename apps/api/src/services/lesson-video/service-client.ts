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
};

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

/** A refused key is the caller's conflict, not a bad gateway, so it keeps that status. */
const SERVICE_CONFLICT = 'IDEMPOTENCY_CONFLICT';

function serviceError(body: ServiceErrorBody | null, fallback: string): AppError {
  const serviceCode = body?.error?.code;
  const message = body?.error?.message || fallback;

  if (serviceCode === SERVICE_CONFLICT) return new AppError(message, serviceCode, 409);
  if (serviceCode) return new AppError(message, serviceCode, 502);

  return new AppError(message, ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 502);
}

async function serviceRequest(
  config: LessonVideoServiceConfig,
  path: string,
  init: RequestInit,
  signal?: AbortSignal,
  timeoutMs = LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS
): Promise<Response> {
  const timeout = AbortSignal.timeout(timeoutMs);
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
    theme: string;
    /** `cloud` narrates with the service's voice; `browser` leaves narration to the player. */
    voice: 'cloud' | 'browser';
    contentHash: string;
    force: boolean;
  },
  signal: AbortSignal,
  /** Names a regeneration attempt, so the service starts a new one instead of replaying this text's video. */
  idempotencyKey?: string
): Promise<Response> {
  const response = await serviceRequest(
    config,
    '/v1/generations',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'Idempotency-Key': idempotencyKey ?? body.contentHash
      },
      body: JSON.stringify(body)
    },
    signal
  );

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as ServiceErrorBody | null;
    throw serviceError(errorBody, 'The lesson video service could not start a generation');
  }

  if (!response.body) {
    throw new AppError('The lesson video service sent no stream', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 502);
  }

  return response;
}

export async function createPlayback(
  config: LessonVideoServiceConfig,
  input: { videoId: string; organizationId: string; lessonId: string; viewer: 'team' | 'student' },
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
        viewer: input.viewer
      })
    },
    signal
  );

  return readJson<ServicePlayback>(response, 'The lesson video service could not issue a playback token');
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
  timeoutMs?: number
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
    timeoutMs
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
  return postAboutVideo(config, scope, 'follow-ups', { answerId }, LESSON_VIDEO_FOLLOW_UP_TIMEOUT_MS);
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

export async function publishVideo(
  config: LessonVideoServiceConfig,
  videoId: string,
  signal?: AbortSignal
): Promise<{ videoId: string; status: string }> {
  const response = await serviceRequest(
    config,
    `/v1/videos/${encodeURIComponent(videoId)}/publish`,
    { method: 'POST' },
    signal
  );

  return readJson<{ videoId: string; status: string }>(
    response,
    'The lesson video service could not publish the video'
  );
}

export async function unpublishVideo(
  config: LessonVideoServiceConfig,
  videoId: string,
  signal?: AbortSignal
): Promise<{ videoId: string; status: string }> {
  const response = await serviceRequest(
    config,
    `/v1/videos/${encodeURIComponent(videoId)}/unpublish`,
    { method: 'POST' },
    signal
  );

  return readJson<{ videoId: string; status: string }>(
    response,
    'The lesson video service could not unpublish the video'
  );
}

export async function deleteVideo(
  config: LessonVideoServiceConfig,
  videoId: string,
  signal?: AbortSignal
): Promise<void> {
  const response = await serviceRequest(
    config,
    `/v1/videos/${encodeURIComponent(videoId)}`,
    { method: 'DELETE' },
    signal
  );

  if (!response.ok && response.status !== 404) {
    const errorBody = (await response.json().catch(() => null)) as ServiceErrorBody | null;
    throw serviceError(errorBody, 'The lesson video service could not delete the video');
  }
}
