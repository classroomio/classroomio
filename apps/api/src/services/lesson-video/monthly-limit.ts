import { env } from '@cio/core/config/env';
import { enforceTokenBalance, getTokenBalance } from '@cio/core/services/agent/usage';
import { getEffectiveOrgLimits, type EffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { capturePlanLimitReached } from '@cio/core/services/posthog';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { waitForEarlierCharges } from '@cio/db/queries/agent';
import {
  claimLessonVideoVoice,
  countLessonVideoUses,
  countTrialTries,
  countTrialVideosOfUser,
  hasVerifiedEmail,
  insertLessonVideoUse,
  listVideosBeingMade,
  lockTrialUser,
  releaseLessonVideoUse,
  renewLessonVideoUse,
  setTrialTry,
  sumReservedUnits,
  type LessonVideoUsePeriod
} from '@cio/db/queries/lesson-video-ref';
import { lockAccountRoot } from '@cio/db/queries/limits';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';
import { LESSON_VIDEO_TRIAL, toResourceUsage, type LessonVideoTrial, type ResourceUsage } from '@cio/utils/plans';

import { estimateLessonVideoUnits, estimateStudioVoiceUnits } from './billing';
import {
  LESSON_VIDEO_CHANGE_CLAIM_TIMEOUT_MS,
  LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS,
  requireVoiceUnitsPerThousandCharacters
} from './config';

/** A running request renews its place, so only one that died leaves a place unrenewed for longer than the timeout. */
const PLACE_RENEWAL_MS = 30_000;
const HELD_PLACE_TIMEOUT_MS = 5 * PLACE_RENEWAL_MS;

function staleBeforeAt(now: Date): Date {
  return new Date(now.getTime() - HELD_PLACE_TIMEOUT_MS);
}

/**
 * An account's new videos this month. A `limit` of null is unlimited. With a `trial` the plan has no Video Maker, and the
 * numbers are the free videos in total, for the account or for the person who asks, whichever has used more.
 */
export type LessonVideoMonth = ResourceUsage & {
  /** When the month's videos and AI credits start again. */
  resetsAt: string;
  hasCredits: boolean;
  trial: { maxTextLength: number; isEmailVerified: boolean; hasTriesLeft: boolean } | null;
};

const isSelfHosted = () => env.PUBLIC_IS_SELFHOSTED === 'true';

function isOnTrial({ limits }: EffectiveOrgLimits): boolean {
  return !isSelfHosted() && limits.lessonVideos.limit === 0;
}

/** The free videos nobody can make any more: the account's of all time, or the person's in every account. */
async function countTrialUses(
  { accountRootId, accountOrgIds }: EffectiveOrgLimits,
  userId: string,
  now: Date,
  dbClient?: DbOrTxClient
): Promise<number> {
  const staleBefore = staleBeforeAt(now);
  const ofAccount = await countLessonVideoUses({ accountRootId, accountOrgIds, staleBefore }, dbClient);
  const ofPerson = await countTrialVideosOfUser({ userId, staleBefore }, dbClient);

  return Math.max(ofAccount, ofPerson);
}

function periodAt(now: Date, { accountRootId, accountOrgIds }: EffectiveOrgLimits): LessonVideoUsePeriod {
  const since = startOfCurrentMonthUtc(now);
  const staleBefore = staleBeforeAt(now);

  return { accountRootId, accountOrgIds, since, staleBefore };
}

function nextMonthStart(now: Date): string {
  const start = startOfCurrentMonthUtc(now);

  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)).toISOString();
}

/** Whether the service may be asked for another free video. Failed ones use none of the free videos, so they have a limit of their own. */
async function hasTrialTriesLeft(
  { accountRootId, accountOrgIds }: EffectiveOrgLimits,
  userId: string,
  now: Date,
  dbClient?: DbOrTxClient
): Promise<boolean> {
  const staleBefore = staleBeforeAt(now);
  const ofAccount = await countTrialTries({ accountRootId, accountOrgIds }, staleBefore, dbClient);
  const ofPerson = await countTrialTries({ userId }, staleBefore, dbClient);

  return Math.max(ofAccount, ofPerson) < LESSON_VIDEO_TRIAL.tries;
}

export async function getLessonVideoMonth(organizationId: string, userId: string): Promise<LessonVideoMonth> {
  const effective = await getEffectiveOrgLimits(organizationId);
  const now = new Date();
  const resetsAt = nextMonthStart(now);
  const { remaining } = await getTokenBalance(organizationId);
  const hasCredits = remaining > 0;

  if (isOnTrial(effective)) {
    const { videos: limit, maxTextLength } = LESSON_VIDEO_TRIAL;
    const trialUses = await countTrialUses(effective, userId, now);
    const isEmailVerified = await hasVerifiedEmail(userId);
    const hasTriesLeft = await hasTrialTriesLeft(effective, userId, now);
    const trial = { maxTextLength, isEmailVerified, hasTriesLeft };

    return { used: Math.min(trialUses, limit), limit, resetsAt, hasCredits, trial };
  }

  const used = await countLessonVideoUses(periodAt(now, effective));
  const limit = isSelfHosted() ? Number.POSITIVE_INFINITY : effective.limits.lessonVideos.limit;

  const usage = toResourceUsage(used, limit);

  return { ...usage, resetsAt, hasCredits, trial: null };
}

function toLimitError(limit: number, now: Date): AppError {
  const resetDate = nextMonthStart(now).slice(0, 10);

  return new AppError(
    `All ${limit} videos of this month are used up. You can make more from ${resetDate}.`,
    ErrorCodes.LESSON_VIDEO_MONTHLY_LIMIT,
    403,
    'lessonVideos'
  );
}

/** The videos someone is having made right now, of these lessons or media library entries. */
export function getVideosBeingMade(organizationId: string, lessonIds: string[]) {
  return listVideosBeingMade({ organizationId, lessonIds, staleBefore: staleBeforeAt(new Date()) });
}

/** The languages in which someone is having a video of this lesson or media library entry made right now. */
export async function getLanguagesBeingMade(lesson: { organizationId: string; lessonId: string }): Promise<string[]> {
  const videos = await getVideosBeingMade(lesson.organizationId, [lesson.lessonId]);

  return videos.map(({ language }) => language);
}

/** A place in the account's monthly limit, held while a video is being made. */
export interface HeldLessonVideoUse {
  useId: string;
  /** The limits of a free video, on a plan without Video Maker. */
  trial: LessonVideoTrial | null;
  /** Requires that the place is still held, right before the service is asked. @throws AppError 504 when it was lost */
  requireHeld: () => Promise<void>;
  /**
   * Requires that the finished free video is still free to make: a place that was not renewed for too long may have
   * gone to someone else. @throws AppError 403 UPGRADE_REQUIRED
   */
  requireRoomToFinish: (tx: DbOrTxClient) => Promise<void>;
  /** Notes that the service is asked for the video, or with false that it refused before it began. */
  noteTry: (isAsked: boolean) => Promise<void>;
  /** Ends the hold, and gives the place back when no new video came of it. */
  settle: () => Promise<void>;
}

/**
 * Holds a place for one new video, before anything is paid for. Requests of one account take turns, so two cannot both
 * get the last place, spend the same credits or make the same lesson's video in one language, and the time that picks the
 * month is also the place's own. The account's credits must cover this video and the ones it is having made. The place is
 * renewed until it is settled. A self-hosted instance has no monthly limit, and a plan without Video Maker has the free
 * videos of the trial.
 * @throws AppError 409 LESSON_VIDEO_IN_PROGRESS while another request makes the lesson's video in this language,
 * 403 UPGRADE_REQUIRED when the free videos or the tries for them are used up, 403 EMAIL_NOT_VERIFIED when a free video is asked for from an
 * address that is not verified, 403 LESSON_VIDEO_MONTHLY_LIMIT when it is used up, 402 TOKEN_LIMIT_REACHED when the
 * credits do not cover the video
 */
export async function holdLessonVideoUse(video: {
  organizationId: string;
  userId: string;
  lessonId: string;
  language: string;
  textLength: number;
  voice: 'cloud' | 'browser';
}): Promise<HeldLessonVideoUse> {
  const { organizationId, userId, lessonId, language, textLength, voice } = video;
  const { useId, trial } = await db.transaction(async (tx) => {
    await lockAccountRoot(organizationId, tx);

    const effective = await getEffectiveOrgLimits(organizationId, tx);
    const now = new Date();
    const staleBefore = staleBeforeAt(now);
    const beingMade = await listVideosBeingMade({ organizationId, lessonIds: [lessonId], staleBefore }, tx);

    if (beingMade.some((other) => other.language === language)) {
      throw new AppError('This video is already being made.', ErrorCodes.LESSON_VIDEO_IN_PROGRESS, 409);
    }

    const isTrial = isOnTrial(effective);
    if (isTrial) await requireTrialRoom({ organizationId, userId }, effective, now, tx);
    else if (!isSelfHosted()) await requireRoom(organizationId, effective, now, tx);

    const maxNarrationCharacters = isTrial ? LESSON_VIDEO_TRIAL.maxNarrationCharacters : undefined;
    const expectedUnits = estimateLessonVideoUnits({ textLength, voice, maxNarrationCharacters });
    await requireCredits(organizationId, effective, { expectedUnits, staleBefore }, tx);

    const { accountRootId } = effective;
    const heldId = await insertLessonVideoUse(
      { accountRootId, organizationId, userId, isTrial, lessonId, language, expectedUnits, startedAt: now },
      tx
    );

    return { useId: heldId, trial: isTrial ? LESSON_VIDEO_TRIAL : null };
  });

  const renew = (dbClient?: DbOrTxClient) => {
    const seenAt = new Date();

    return renewLessonVideoUse(useId, { seenAt, staleBefore: staleBeforeAt(seenAt) }, dbClient);
  };
  const renewing = setInterval(() => {
    renew().catch((error) => console.error('lesson-video: renewing a place in the monthly limit failed', error));
  }, PLACE_RENEWAL_MS);
  renewing.unref();

  return {
    useId,
    trial,
    requireHeld: async () => {
      const isHeld = await renew();
      if (isHeld) return;

      throw new AppError(
        'This video could not be started in time. Try again.',
        ErrorCodes.LESSON_VIDEO_GENERATION_FAILED,
        504
      );
    },
    requireRoomToFinish: async (tx) => {
      if (!trial) return;

      await lockAccountRoot(organizationId, tx);
      await lockTrialUser(userId, tx);
      const isHeld = await renew(tx);
      if (isHeld) return;

      const effective = await getEffectiveOrgLimits(organizationId, tx);
      const used = isOnTrial(effective) ? await countTrialUses(effective, userId, new Date(), tx) : 0;
      if (used >= trial.videos) throw toTrialUsedUpError();
    },
    noteTry: (isAsked) => setTrialTry(useId, isAsked ? new Date() : null),
    settle: async () => {
      clearInterval(renewing);
      await releaseLessonVideoUse(useId).catch((error) =>
        console.error('lesson-video: giving back a place in the monthly limit failed', error)
      );
    }
  };
}

/**
 * Claims a stored video for its studio voice, once the account's credits cover that voice and every video it is having
 * made or voiced.
 * @returns null when the video was deleted
 * @throws AppError 402 TOKEN_LIMIT_REACHED
 */
export async function holdStudioVoice(video: {
  organizationId: string;
  lessonVideoRefId: string;
  narrationLength: number | null;
}): Promise<string | null> {
  const { organizationId, lessonVideoRefId, narrationLength } = video;

  return db.transaction(async (tx) => {
    await lockAccountRoot(organizationId, tx);
    const now = new Date();
    const effective = await getEffectiveOrgLimits(organizationId, tx);
    const expectedUnits = estimateStudioVoiceUnits(narrationLength);
    await requireCredits(organizationId, effective, { expectedUnits, staleBefore: staleBeforeAt(now) }, tx);

    const deletionStaleBefore = new Date(now.getTime() - LESSON_VIDEO_CHANGE_CLAIM_TIMEOUT_MS).toISOString();

    return claimLessonVideoVoice(lessonVideoRefId, deletionStaleBefore, expectedUnits, tx);
  });
}

function toTrialUsedUpError(): AppError {
  return new AppError(
    `The ${LESSON_VIDEO_TRIAL.videos} free videos are used up. Upgrade your plan to make more.`,
    ErrorCodes.UPGRADE_REQUIRED,
    403,
    'lessonVideos'
  );
}

/**
 * Requires credits for one more video or voice, on top of the ones being made and the finished ones that are not charged
 * yet. No charge of the account commits while the amounts are read, so none is missed or counted twice.
 */
async function requireCredits(
  organizationId: string,
  { accountRootId, accountOrgIds }: EffectiveOrgLimits,
  { expectedUnits, staleBefore }: { expectedUnits: number; staleBefore: Date },
  tx: DbOrTxClient
): Promise<void> {
  await waitForEarlierCharges(tx, accountRootId);
  const voiceUnits = requireVoiceUnitsPerThousandCharacters();
  const voiceStaleBefore = new Date(Date.now() - LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS);
  const period = { accountRootId, accountOrgIds, staleBefore, voiceStaleBefore };
  const reserved = await sumReservedUnits(period, voiceUnits, tx);

  await enforceTokenBalance(organizationId, { needed: expectedUnits + reserved, dbClient: tx });
}

async function requireTrialRoom(
  { organizationId, userId }: { organizationId: string; userId: string },
  effective: EffectiveOrgLimits,
  now: Date,
  tx: DbOrTxClient
): Promise<void> {
  await lockTrialUser(userId, tx);

  const { videos: limit } = LESSON_VIDEO_TRIAL;
  const used = await countTrialUses(effective, userId, now, tx);

  if (used >= limit) {
    reportLimitReached(organizationId, effective, { limit, used });

    throw toTrialUsedUpError();
  }

  const hasTriesLeft = await hasTrialTriesLeft(effective, userId, now, tx);
  if (!hasTriesLeft) {
    throw new AppError(
      'Free videos failed too many times. Upgrade your plan to make videos.',
      ErrorCodes.UPGRADE_REQUIRED,
      403,
      'lessonVideos'
    );
  }

  const isEmailVerified = await hasVerifiedEmail(userId, tx);
  if (isEmailVerified) return;

  throw new AppError('Verify your email address to make a free video.', ErrorCodes.EMAIL_NOT_VERIFIED, 403);
}

function reportLimitReached(
  orgId: string,
  { planName }: EffectiveOrgLimits,
  { limit, used }: { limit: number; used: number }
): void {
  capturePlanLimitReached({
    orgId,
    limitType: 'lesson_videos',
    plan: planName,
    limit,
    current: used,
    blocked: true
  });
}

async function requireRoom(
  organizationId: string,
  effective: EffectiveOrgLimits,
  now: Date,
  dbClient: DbOrTxClient
): Promise<void> {
  const limit = effective.limits.lessonVideos.limit;
  const used = await countLessonVideoUses(periodAt(now, effective), dbClient);
  if (used < limit) return;

  reportLimitReached(organizationId, effective, { limit, used });

  throw toLimitError(limit, now);
}
