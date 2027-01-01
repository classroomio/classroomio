import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  claimLessonVideoVoice,
  forgetExpectedVoiceUnits,
  finishLessonVideoUse,
  getLessonVideoRefByHash,
  getLessonVideoRefByRegenerationKey,
  getLessonVideoRefByServiceVideoId,
  hasLessonVideoVoiceCharge,
  isLessonDeleted,
  noteStoredLessonVideos,
  refreshLessonVideoVoice,
  releaseLessonVideoVoice,
  saveLessonVideoRef,
  updateLessonVideoRefSettings
} from '@cio/db/queries/lesson-video-ref';
import { db, type TxClient } from '@cio/db/drizzle';
import type { TLessonVideoCharge, TLessonVideoRef } from '@cio/db/types';
import type { LessonVideoTrial } from '@cio/utils/plans';
import {
  ZLessonVideoTheme,
  type TLessonVideoLanguage,
  type TLessonVideoTheme
} from '@cio/utils/validation/lesson-video';

import { chargeLessonVideo, chargeOwedLessonVideos, noteLessonVideoReceipt } from './billing';
import {
  LESSON_VIDEO_CHANGE_CLAIM_TIMEOUT_MS,
  LESSON_VIDEO_GENERATION_TIMEOUT_MS,
  LESSON_VIDEO_STREAM_IDLE_TIMEOUT_MS,
  LESSON_VIDEO_VOICE_CLAIM_REFRESH_MS,
  requireLessonVideoService,
  requireVoiceUnitsPerThousandCharacters,
  type LessonVideoServiceConfig
} from './config';
import { holdLessonVideoUse, holdStudioVoice, type HeldLessonVideoUse } from './monthly-limit';
import { parseSseFrame, splitSseFrames } from './sse';
import {
  createPlayback,
  getNarrationLength,
  isServiceOutcomeUnknown,
  isServiceVideoMissing,
  startGeneration,
  startStudioVoice,
  supportsVideoLimits,
  type LessonVideoEventName,
  type ServicePlayback,
  type ServiceVideoLimits
} from './service-client';
import { buildLessonVideoSource, lessonVideoGenerationKey, type LessonVideoSource } from './source';

export type LessonVideoStreamEvent = { event: LessonVideoEventName; data: Record<string, unknown> };

export interface LessonVideoRequest {
  organizationId: string;
  userId: string;
  /** Null for a media library video, whose entry `lessonId` then names. */
  courseId: string | null;
  lessonId: string;
  lessonTitle: string;
  courseTitle: string;
  /** The text a teacher gave for the video, in place of a lesson's. */
  ownText?: string;
  language: TLessonVideoLanguage;
  theme?: TLessonVideoTheme;
  voice: 'cloud' | 'browser';
  force: boolean;
  regenerationKey?: string;
  viewer: 'team' | 'student';
  /** Stops the request until the service is asked for a new video. */
  signal?: AbortSignal;
}

export type LessonVideoRun =
  | { cached: true; contentHash: string; event: LessonVideoStreamEvent }
  | { cached: false; contentHash: string; events: AsyncGenerator<LessonVideoStreamEvent> };

async function readServiceEvents(
  response: Response,
  onAbort: AbortController
): Promise<AsyncGenerator<LessonVideoStreamEvent>> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  return (async function* relay() {
    try {
      while (true) {
        const idle = setTimeout(() => onAbort.abort(), LESSON_VIDEO_STREAM_IDLE_TIMEOUT_MS);
        const chunk = await reader.read().finally(() => clearTimeout(idle));

        if (chunk.done) break;

        buffer += decoder.decode(chunk.value, { stream: true });
        const { frames, rest } = splitSseFrames(buffer);
        buffer = rest;

        for (const frame of frames) {
          const parsed = parseSseFrame(frame);
          if (!parsed) continue;

          if (parsed.event !== 'op' && parsed.event !== 'clip' && parsed.event !== 'done' && parsed.event !== 'error') {
            continue;
          }

          yield { event: parsed.event, data: parsed.data as Record<string, unknown> };
        }
      }
    } finally {
      reader.cancel().catch(() => {});
    }
  })();
}

/**
 * A regeneration must produce a new video. A service that answers with an id we already hold would
 * have us overwrite — and so silently replace — the video students are watching, so that is an
 * error rather than a save. Only the attempt that made the video may be answered with it again.
 */
async function refuseReusedVideoId(organizationId: string, videoId: string, regenerationKey?: string): Promise<void> {
  const existing = await getLessonVideoRefByServiceVideoId({ organizationId, serviceVideoId: videoId });
  if (!existing) return;

  const isSameAttempt = regenerationKey !== undefined && existing.regenerationKey === regenerationKey;
  if (isSameAttempt) return;

  throw new AppError(
    'The lesson video service returned a video that already exists instead of a new one',
    ErrorCodes.LESSON_VIDEO_SERVICE_ERROR,
    502
  );
}

type FinishedGeneration = {
  request: LessonVideoRequest;
  contentHash: string;
  config: LessonVideoServiceConfig;
  place: HeldLessonVideoUse;
};

/**
 * Saves a finished video together with what it owes and its place in the monthly limit, so none of them is ever there
 * without the others. A video whose lesson or library entry was deleted meanwhile has nothing to be saved to: it was
 * still made, so it is charged and counted, and the error is thrown.
 */
async function saveFinishedVideo(
  { request, contentHash, config, place }: FinishedGeneration,
  done: { videoId: string; theme?: TLessonVideoTheme; receipt: unknown }
): Promise<{ saved: TLessonVideoRef; charge: TLessonVideoCharge | null }> {
  const { organizationId, userId, courseId, lessonId, language, regenerationKey } = request;
  const { videoId: serviceVideoId, theme, receipt } = done;
  const { useId } = place;
  const note = (tx: TxClient) =>
    noteLessonVideoReceipt(
      { organizationId, userId, courseId, lessonId, serviceVideoId, serviceKey: config.serviceKey, receipt },
      tx
    );

  try {
    return await db.transaction(async (tx) => {
      await place.requireRoomToFinish(tx);
      const charge = await note(tx);
      const saved = await saveLessonVideoRef(
        {
          organizationId,
          courseId,
          lessonId,
          serviceVideoId,
          contentHash,
          language,
          theme,
          voiceEnabled: request.voice === 'cloud',
          regenerationKey,
          generatedAt: charge?.generatedAt,
          useId
        },
        tx
      );

      return { saved, charge };
    });
  } catch (error) {
    const isGone = await isLessonDeleted(lessonId);
    if (isGone) {
      await db.transaction(async (tx) => {
        await note(tx);
        await finishLessonVideoUse(useId, new Date().toISOString(), tx);
      });
    }

    throw error;
  }
}

async function* finishGeneration(
  generation: FinishedGeneration & { events: AsyncGenerator<LessonVideoStreamEvent>; stopDeadline: () => void }
): AsyncGenerator<LessonVideoStreamEvent> {
  const { request, place, events, stopDeadline } = generation;
  let sawDone = false;

  try {
    for await (const event of events) {
      if (event.event === 'done') {
        sawDone = true;
        stopDeadline();

        const videoId = typeof event.data.videoId === 'string' ? event.data.videoId : '';
        const playback = event.data.playback ?? null;
        const shownTheme = ZLessonVideoTheme.safeParse((playback as { theme?: unknown } | null)?.theme);

        if (!videoId)
          throw new AppError('The service finished without a video id', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 502);

        if (request.force) await refuseReusedVideoId(request.organizationId, videoId, request.regenerationKey);

        const { saved, charge } = await saveFinishedVideo(generation, {
          videoId,
          theme: shownTheme.data ?? request.theme,
          receipt: event.data.usageReceipt
        });
        const metered = charge ? await chargeLessonVideo(charge.id) : false;

        yield {
          event: 'done',
          data: { videoId, status: saved.status, cached: false, playback, metered }
        };

        continue;
      }

      yield event;
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      if (sawDone) return;

      throw new AppError('Lesson video generation timed out', ErrorCodes.LESSON_VIDEO_GENERATION_FAILED, 504);
    }

    throw error;
  } finally {
    stopDeadline();
    await place.settle();
  }

  if (!sawDone) {
    throw new AppError(
      'The lesson video service ended without finishing',
      ErrorCodes.LESSON_VIDEO_GENERATION_FAILED,
      502
    );
  }
}

type ClaimedVoice = { ref: TLessonVideoRef; userId: string; claimId: string };

/**
 * Has the service voice a stored video, and charges the voice from the receipt. Reads to the end even when the
 * teacher has left, because the service bills the voice once it is made.
 */
async function voiceStoredVideo(
  config: LessonVideoServiceConfig,
  request: ClaimedVoice
): Promise<{ playback: ServicePlayback; metered: boolean }> {
  const { organizationId, courseId, ownerId: lessonId, language, serviceVideoId } = request.ref;
  const video = { videoId: serviceVideoId, organizationId, lessonId };
  const serviceAbort = new AbortController();
  const response = await startStudioVoice(config, video, serviceAbort.signal);
  let sawDone = false;
  let metered = false;

  for await (const event of await readServiceEvents(response, serviceAbort)) {
    if (event.event === 'error') {
      const { code, message } = event.data;
      if (code === ErrorCodes.LESSON_VIDEO_LIMIT_REACHED && typeof message === 'string') {
        throw new AppError(message, code, 409);
      }

      throw new Error(`the service answered ${String(code)}`);
    }
    if (event.event !== 'done') continue;

    sawDone = true;

    const { usageReceipt: receipt } = event.data;
    const { serviceKey } = config;
    const charge = await db.transaction(async (tx) => {
      await forgetExpectedVoiceUnits(request.claimId, tx);

      return noteLessonVideoReceipt(
        { organizationId, userId: request.userId, courseId, lessonId, serviceVideoId, serviceKey, receipt },
        tx
      );
    });
    metered = charge ? await chargeLessonVideo(charge.id) : false;
  }

  if (!sawDone) throw new Error('the service ended without its final answer');

  const playback = await createPlayback(config, { ...video, viewer: 'team' });
  if (playback.voice !== 'cloud') throw new Error('the service left the video without a studio voice');

  await updateLessonVideoRefSettings({ organizationId, lessonId, language, serviceVideoId, voiceEnabled: true });

  return { playback, metered };
}

/** Voices a stored video that cannot be deleted meanwhile, so what the voice cost is always charged to its video. */
async function voiceClaimedVideo(
  config: LessonVideoServiceConfig,
  request: ClaimedVoice
): Promise<{ playback: ServicePlayback; metered: boolean }> {
  const { organizationId, ownerId: lessonId } = request.ref;
  const { claimId } = request;

  const refreshing = setInterval(() => {
    refreshLessonVideoVoice(claimId, { organizationId, lessonId }).catch((error) =>
      console.error('lesson-video: refreshing a voice claim failed', error)
    );
  }, LESSON_VIDEO_VOICE_CLAIM_REFRESH_MS);

  try {
    return await voiceStoredVideo(config, request);
  } finally {
    clearInterval(refreshing);
    await releaseLessonVideoVoice(claimId);
  }
}

function toVoiceFailedError(): AppError {
  return new AppError(
    "The studio voice could not be added. The video keeps the browser's voice.",
    ErrorCodes.LESSON_VIDEO_VOICE_FAILED,
    502
  );
}

async function* studioVoiceEvents(
  config: LessonVideoServiceConfig,
  request: ClaimedVoice
): AsyncGenerator<LessonVideoStreamEvent> {
  const { serviceVideoId, status } = request.ref;
  const voiced = await voiceClaimedVideo(config, request).catch((error) => {
    if (error instanceof AppError && error.code === ErrorCodes.LESSON_VIDEO_LIMIT_REACHED) throw error;

    console.error('lesson-video: adding the studio voice failed', { serviceVideoId }, error);

    throw toVoiceFailedError();
  });

  yield { event: 'done', data: { videoId: serviceVideoId, status, cached: true, ...voiced } };
}

/**
 * Turns the studio voice on for a stored video. A video the browser reads gets its voice from the service, after
 * the same checks as a generation; one whose voice was made but never noted is only charged. Any other video
 * already speaks, so only the setting is saved.
 */
export async function prepareStudioVoice(request: {
  ref: TLessonVideoRef;
  userId: string;
}): Promise<AsyncGenerator<LessonVideoStreamEvent>> {
  const config = requireLessonVideoService();
  const { organizationId, ownerId: lessonId, language, serviceVideoId, status } = request.ref;
  const playback = await createPlayback(config, {
    videoId: serviceVideoId,
    organizationId,
    lessonId,
    viewer: 'team'
  });

  if (playback.voice === 'browser') {
    requireVoiceUnitsPerThousandCharacters();
    await chargeOwedLessonVideos(organizationId);
    const narrationLength = await getNarrationLength(config, serviceVideoId);
    const claimId = await holdStudioVoice({ organizationId, lessonVideoRefId: request.ref.id, narrationLength });
    if (!claimId) throw toVoiceFailedError();

    return studioVoiceEvents(config, { ...request, claimId });
  }

  const isNoted = playback.voice !== 'cloud' || (await hasLessonVideoVoiceCharge({ organizationId, serviceVideoId }));
  if (!isNoted) {
    const deletionStaleBefore = new Date(Date.now() - LESSON_VIDEO_CHANGE_CLAIM_TIMEOUT_MS).toISOString();
    const claimId = await claimLessonVideoVoice(request.ref.id, deletionStaleBefore);
    if (!claimId) throw toVoiceFailedError();

    return studioVoiceEvents(config, { ...request, claimId });
  }

  await updateLessonVideoRefSettings({ organizationId, lessonId, language, serviceVideoId, voiceEnabled: true });

  return (async function* alreadyVoiced() {
    yield {
      event: 'done' as const,
      data: { videoId: serviceVideoId, status, cached: true, playback, metered: false }
    };
  })();
}

/**
 * A stored video is worth replaying only while the service still has it. A pointer whose video is
 * gone is a cache miss, not an error, so the request reaches the service and makes a new one.
 */
async function playbackForStored(
  config: LessonVideoServiceConfig,
  request: LessonVideoRequest,
  videoId: string
): Promise<ServicePlayback | null> {
  try {
    return await createPlayback(
      config,
      {
        videoId,
        organizationId: request.organizationId,
        lessonId: request.lessonId,
        viewer: request.viewer
      },
      request.signal
    );
  } catch (error) {
    if (isServiceVideoMissing(error)) return null;

    throw error;
  }
}

/** The video a request is answered with again: the one its regeneration attempt made, or the one of the same text. */
function findStoredVideo(request: LessonVideoRequest, contentHash: string): Promise<TLessonVideoRef | null> {
  const { organizationId, lessonId, language, force, regenerationKey } = request;

  if (!force) return getLessonVideoRefByHash({ organizationId, lessonId, contentHash, language });
  if (!regenerationKey) return Promise.resolve(null);

  return getLessonVideoRefByRegenerationKey({ organizationId, lessonId, language, regenerationKey });
}

/**
 * Resolves one explain-as-video request: a stored video for the lesson's current text is
 * replayed with a fresh playback token and charges nothing; otherwise a video that is already being
 * made, the monthly limit and the balance are checked before the service is called, so the request
 * gets a 409, a 403 or a 402 rather than an error inside a stream.
 */
export async function prepareLessonVideo(request: LessonVideoRequest): Promise<LessonVideoRun> {
  const config = requireLessonVideoService();
  const source = await buildLessonVideoSource({
    organizationId: request.organizationId,
    lessonId: request.lessonId,
    lessonTitle: request.lessonTitle,
    courseTitle: request.courseTitle,
    language: request.language,
    ownText: request.ownText
  });

  if (!source.text) {
    throw new AppError('This lesson has no text to turn into a video yet', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const stored = await findStoredVideo(request, source.hash);

  if (stored) {
    const replay = await playbackForStored(config, request, stored.serviceVideoId);

    const lacksVoice = replay?.voice === 'browser' || (replay?.voice === 'cloud' && !stored.voiceEnabled);

    if (lacksVoice && request.voice === 'cloud') {
      const events = await prepareStudioVoice({ ref: stored, userId: request.userId });

      return { cached: false, contentHash: source.hash, events };
    }

    if (replay) {
      return {
        cached: true,
        contentHash: source.hash,
        event: {
          event: 'done',
          data: { videoId: stored.serviceVideoId, status: stored.status, cached: true, playback: replay }
        }
      };
    }
  }

  requireVoiceUnitsPerThousandCharacters();

  const { organizationId, userId, lessonId, language, voice } = request;
  await chargeOwedLessonVideos(organizationId);
  const place = await holdLessonVideoUse({
    organizationId,
    userId,
    lessonId,
    language,
    voice,
    textLength: source.length
  });

  try {
    const newest = await findStoredVideo(request, source.hash);
    const wasMadeMeanwhile = newest !== null && newest.id !== stored?.id;

    if (wasMadeMeanwhile) {
      await place.settle();

      return await prepareLessonVideo(request);
    }

    return await startNewVideo(config, request, source, place);
  } catch (error) {
    await place.settle();

    throw error;
  }
}

function generationKey(
  { force, regenerationKey, language, theme, voice }: LessonVideoRequest,
  { hash: contentHash }: LessonVideoSource,
  limits: ServiceVideoLimits | undefined
): string | undefined {
  if (!force) return lessonVideoGenerationKey({ contentHash, theme, voice, limits });
  if (!regenerationKey) return undefined;

  const limitParts = limits ? [limits.maxNarrationCharacters, limits.maxEditCharacters] : [];

  return [regenerationKey, language, ...limitParts].join('-');
}

function requireTrialLength({ length }: LessonVideoSource, { maxTextLength }: LessonVideoTrial): void {
  if (length <= maxTextLength) return;

  const counted = length.toLocaleString('en');
  const allowed = maxTextLength.toLocaleString('en');

  throw new AppError(
    `This text has ${counted} characters. A free video is made from at most ${allowed}.`,
    ErrorCodes.LESSON_VIDEO_TEXT_TOO_LONG,
    400
  );
}

/** A trial video must cost no more than its limits allow, so it is not made by a service that would ignore them. */
async function requireVideoLimits(
  config: LessonVideoServiceConfig,
  { maxNarrationCharacters, maxEditCharacters }: LessonVideoTrial
): Promise<ServiceVideoLimits> {
  if (await supportsVideoLimits(config)) return { maxNarrationCharacters, maxEditCharacters };

  throw new AppError(
    'Free videos cannot be made right now. Try again later.',
    ErrorCodes.LESSON_VIDEO_TRIAL_UNAVAILABLE,
    503
  );
}

/**
 * Has the service make a new video. From then on it is paid for, so only a service that is silent or takes too long ends
 * it early, not a teacher who leaves.
 */
async function startNewVideo(
  config: LessonVideoServiceConfig,
  request: LessonVideoRequest,
  source: LessonVideoSource,
  place: HeldLessonVideoUse
): Promise<LessonVideoRun> {
  const { trial } = place;
  if (trial) requireTrialLength(source, trial);

  request.signal?.throwIfAborted();

  await noteStoredLessonVideos({ organizationId: request.organizationId, lessonId: request.lessonId });

  const limits = trial ? await requireVideoLimits(config, trial) : undefined;
  await place.requireHeld();
  if (trial) await place.noteTry(true);

  const idempotencyKey = generationKey(request, source, limits);
  const serviceAbort = new AbortController();
  const deadline = setTimeout(() => serviceAbort.abort(), LESSON_VIDEO_GENERATION_TIMEOUT_MS);
  const stopDeadline = () => clearTimeout(deadline);

  try {
    const response = await startGeneration(
      config,
      {
        organizationId: request.organizationId,
        courseId: request.courseId ?? request.lessonId,
        lessonId: request.lessonId,
        courseTitle: request.courseTitle,
        lessonTitle: request.lessonTitle,
        text: source.text,
        language: request.language,
        theme: request.theme,
        voice: request.voice,
        contentHash: source.hash,
        force: request.force,
        limits
      },
      serviceAbort.signal,
      idempotencyKey
    );
    const events = await readServiceEvents(response, serviceAbort);

    return {
      cached: false,
      contentHash: source.hash,
      events: finishGeneration({ request, contentHash: source.hash, config, place, events, stopDeadline })
    };
  } catch (error) {
    stopDeadline();
    const isRefusedByService = error instanceof AppError && !isServiceOutcomeUnknown(error);
    if (trial && isRefusedByService) await place.noteTry(false);

    throw error;
  }
}
