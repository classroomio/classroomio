import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  listOwedLessonVideoCharges,
  lockLessonVideoCharge,
  markLessonVideoCharged,
  noteLessonVideoGeneration
} from '@cio/db/queries/lesson-video-ref';
import type { TLessonVideoCharge } from '@cio/db/types';
import { recordFlatCostUnits, recordTokenUsage } from '@cio/core/services/agent/usage';
import { LESSON_VIDEO_USAGE_NAME } from '@cio/utils/validation/lesson-video';

import {
  LESSON_VIDEO_EXPECTED_NARRATION,
  LESSON_VIDEO_EXPECTED_TOKENS,
  LESSON_VIDEO_MAX_METERED_TOKENS,
  LESSON_VIDEO_MAX_METERED_TTS_CHARACTERS,
  requireVoiceUnitsPerThousandCharacters
} from './config';
import { verifyServiceReceipt } from './receipt';

/** `ai_token_usage.course_id` is NOT NULL but carries no FK, so a video without a course uses the nil UUID. */
const UNATTRIBUTED_COURSE_ID = '00000000-0000-0000-0000-000000000000';

function toVoiceUnits(characters: number, unitsPerThousand: number): number {
  return Math.ceil((characters * unitsPerThousand) / 1000);
}

/** What a new video is expected to cost, from the length of its text. A trial video says no more than its limit. */
export function estimateLessonVideoUnits(video: {
  textLength: number;
  voice: 'cloud' | 'browser';
  maxNarrationCharacters?: number;
}): number {
  if (video.voice === 'browser') return LESSON_VIDEO_EXPECTED_TOKENS;

  const { least, most } = LESSON_VIDEO_EXPECTED_NARRATION;
  const longest = Math.min(most, video.maxNarrationCharacters ?? most);
  const narration = Math.min(Math.max(video.textLength, least), longest);

  return LESSON_VIDEO_EXPECTED_TOKENS + toVoiceUnits(narration, requireVoiceUnitsPerThousandCharacters());
}

/** What the studio voice of a stored video is expected to cost. Without the length of its narration, the most a video is expected to say. */
export function estimateStudioVoiceUnits(narrationLength: number | null): number {
  return toVoiceUnits(
    narrationLength ?? LESSON_VIDEO_EXPECTED_NARRATION.most,
    requireVoiceUnitsPerThousandCharacters()
  );
}

function clampCount(value: number, max: number): number {
  return Math.min(Math.floor(value), max);
}

/**
 * Notes what a finished generation owes, from the service's signed receipt. Returns null, and notes nothing,
 * for a receipt that does not verify or names another organization, lesson or video. A receipt without a
 * voice provider owes no voice.
 */
export async function noteLessonVideoReceipt(
  input: {
    organizationId: string;
    userId: string;
    courseId: string | null;
    lessonId: string;
    serviceVideoId: string;
    serviceKey: string;
    receipt: unknown;
  },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoCharge | null> {
  const { organizationId, userId, courseId, lessonId, serviceVideoId } = input;
  const verified = verifyServiceReceipt(input.receipt, input.serviceKey);

  if (!verified) {
    console.error('lesson-video: discarding an usage receipt that did not verify', { organizationId, serviceVideoId });

    return null;
  }

  const { payload } = verified;
  const ownershipMatches =
    payload.organizationId === organizationId && payload.lessonId === lessonId && payload.videoId === serviceVideoId;

  if (!ownershipMatches) {
    console.error('lesson-video: discarding an usage receipt for another organization, lesson or video', {
      organizationId,
      serviceVideoId
    });

    return null;
  }

  const promptTokens = clampCount(payload.llm.promptTokens, LESSON_VIDEO_MAX_METERED_TOKENS);
  const completionTokens = clampCount(payload.llm.completionTokens, LESSON_VIDEO_MAX_METERED_TOKENS - promptTokens);
  const voiceCharacters = payload.tts.provider
    ? clampCount(payload.tts.characters, LESSON_VIDEO_MAX_METERED_TTS_CHARACTERS)
    : 0;

  return noteLessonVideoGeneration(
    {
      organizationId,
      userId,
      courseId,
      lessonId,
      serviceVideoId,
      generatedAt: payload.generatedAt,
      promptTokens,
      completionTokens,
      voiceCharacters
    },
    dbClient
  );
}

/**
 * Charges what a noted generation still owes, in one transaction. Returns false when nothing was owed or the
 * charge failed; a failed charge stays owed.
 */
export async function chargeLessonVideo(chargeId: string): Promise<boolean> {
  try {
    const voiceUnits = requireVoiceUnitsPerThousandCharacters();

    return await db.transaction(async (tx) => {
      const charge = await lockLessonVideoCharge(chargeId, tx);
      if (!charge) return false;

      const { organizationId, userId, promptTokens, completionTokens, voiceCharacters } = charge;
      const totalTokens = charge.chargedAt ? 0 : promptTokens + completionTokens;
      const owedCharacters = voiceCharacters - charge.chargedVoiceCharacters;
      if (totalTokens === 0 && owedCharacters <= 0) return false;

      const courseId = charge.courseId ?? UNATTRIBUTED_COURSE_ID;
      await markLessonVideoCharged({ id: charge.id, voiceCharacters }, tx);

      if (totalTokens > 0) {
        const usage = { promptTokens, completionTokens, totalTokens };
        await recordTokenUsage(organizationId, userId, courseId, usage, LESSON_VIDEO_USAGE_NAME, tx);
      }

      if (owedCharacters > 0) {
        const units = toVoiceUnits(owedCharacters, voiceUnits);
        await recordFlatCostUnits(organizationId, userId, courseId, units, LESSON_VIDEO_USAGE_NAME, tx);
      }

      return true;
    });
  } catch (error) {
    console.error('lesson-video: charging a video failed; it stays owed', error);

    return false;
  }
}

/** Charges the organization's videos that could not be charged at the time, deleted ones included. */
export async function chargeOwedLessonVideos(organizationId: string): Promise<void> {
  const owed = await listOwedLessonVideoCharges(organizationId);

  for (const { id } of owed) await chargeLessonVideo(id);
}
