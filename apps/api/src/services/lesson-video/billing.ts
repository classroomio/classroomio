import { claimLessonVideoRefMetering, releaseLessonVideoRefMetering } from '@cio/db/queries/lesson-video-ref';
import { recordFlatCostUnits, recordTokenUsage } from '@cio/core/services/agent/usage';

import {
  LESSON_VIDEO_MAX_METERED_TOKENS,
  LESSON_VIDEO_MAX_METERED_TTS_CHARACTERS,
  getTtsUnitsPerThousandChars
} from './config';
import { verifyServiceReceipt } from './receipt';

const FLAT_COST_MODEL = 'lesson-video-tts';

export interface LessonVideoMeteringOutcome {
  metered: boolean;
  tokens: number;
  ttsCharacters: number;
}

function clampCount(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;

  return Math.min(Math.floor(value), max);
}

/**
 * Charges one finished generation from the service's signed receipt: model tokens plus the
 * characters cloud TTS actually spoke. Nothing is charged for the browser voice, because a
 * receipt without a TTS provider reports zero characters.
 *
 * The claim is atomic, so two viewers of the same `done` event cannot charge twice; a failed
 * charge releases the claim so the next read retries instead of losing the money silently.
 */
export async function meterLessonVideoGeneration(input: {
  organizationId: string;
  userId: string;
  courseId: string;
  lessonId: string;
  serviceVideoId: string;
  serviceKey: string;
  receipt: unknown;
}): Promise<LessonVideoMeteringOutcome> {
  const verified = verifyServiceReceipt(input.receipt, input.serviceKey);

  if (!verified) {
    console.error('lesson-video: discarding an usage receipt whose signature did not verify', {
      organizationId: input.organizationId,
      serviceVideoId: input.serviceVideoId
    });

    return { metered: false, tokens: 0, ttsCharacters: 0 };
  }

  const { payload, signature } = verified;
  const ownershipMatches =
    payload.organizationId === input.organizationId &&
    payload.lessonId === input.lessonId &&
    payload.videoId === input.serviceVideoId;

  if (!ownershipMatches) {
    console.error('lesson-video: discarding an usage receipt for another organization, lesson or video', {
      organizationId: input.organizationId,
      serviceVideoId: input.serviceVideoId
    });

    return { metered: false, tokens: 0, ttsCharacters: 0 };
  }

  const requestedPromptTokens = clampCount(payload.llm.promptTokens, LESSON_VIDEO_MAX_METERED_TOKENS);
  const requestedCompletionTokens = clampCount(payload.llm.completionTokens, LESSON_VIDEO_MAX_METERED_TOKENS);
  const tokens = Math.min(requestedPromptTokens + requestedCompletionTokens, LESSON_VIDEO_MAX_METERED_TOKENS);
  const promptTokens = Math.min(requestedPromptTokens, tokens);
  const completionTokens = tokens - promptTokens;
  const ttsCharacters = payload.tts.provider
    ? clampCount(payload.tts.characters, LESSON_VIDEO_MAX_METERED_TTS_CHARACTERS)
    : 0;
  const ttsUnits = Math.ceil((ttsCharacters * getTtsUnitsPerThousandChars()) / 1000);

  if (tokens === 0 && ttsUnits === 0) {
    return { metered: false, tokens: 0, ttsCharacters: 0 };
  }

  const claim = await claimLessonVideoRefMetering({
    organizationId: input.organizationId,
    serviceVideoId: input.serviceVideoId,
    metering: { signature, tokens, ttsCharacters, meteredAt: new Date().toISOString() }
  });

  if (!claim) {
    return { metered: false, tokens: 0, ttsCharacters: 0 };
  }

  try {
    if (tokens > 0) {
      await recordTokenUsage(
        input.organizationId,
        input.userId,
        input.courseId,
        { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens },
        payload.llm.model || 'lesson-video'
      );
    }

    if (ttsUnits > 0) {
      await recordFlatCostUnits(input.organizationId, input.userId, input.courseId, ttsUnits, FLAT_COST_MODEL);
    }
  } catch (error) {
    console.error('lesson-video: metering failed after a saved video; releasing the claim to retry', error);

    await releaseLessonVideoRefMetering({
      organizationId: input.organizationId,
      serviceVideoId: input.serviceVideoId,
      signature
    }).catch((releaseError) => {
      console.error('lesson-video: could not release the metering claim', releaseError);
    });

    return { metered: false, tokens: 0, ttsCharacters: 0 };
  }

  return { metered: true, tokens, ttsCharacters };
}
