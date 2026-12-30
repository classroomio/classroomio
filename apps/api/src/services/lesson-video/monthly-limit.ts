import { env } from '@cio/core/config/env';
import { getEffectiveOrgLimits, type EffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { capturePlanLimitReached } from '@cio/core/services/posthog';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  countLessonVideoUses,
  insertLessonVideoUse,
  listVideosBeingMade,
  releaseLessonVideoUse,
  renewLessonVideoUse,
  type LessonVideoUsePeriod
} from '@cio/db/queries/lesson-video-ref';
import { lockAccountRoot } from '@cio/db/queries/limits';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';
import { toResourceUsage, type ResourceUsage } from '@cio/utils/plans';

/** A running request renews its place, so only one that died leaves a place unrenewed for longer than the timeout. */
const PLACE_RENEWAL_MS = 30_000;
const HELD_PLACE_TIMEOUT_MS = 5 * PLACE_RENEWAL_MS;

function staleBeforeAt(now: Date): Date {
  return new Date(now.getTime() - HELD_PLACE_TIMEOUT_MS);
}

/** An account's new videos this month. A `limit` of null is unlimited, and 0 means the plan has no Video Maker. */
export type LessonVideoMonth = ResourceUsage & { resetsAt: string };

function periodAt(now: Date, { accountRootId, accountOrgIds }: EffectiveOrgLimits): LessonVideoUsePeriod {
  const since = startOfCurrentMonthUtc(now);
  const staleBefore = staleBeforeAt(now);

  return { accountRootId, accountOrgIds, since, staleBefore };
}

function nextMonthStart(now: Date): string {
  const start = startOfCurrentMonthUtc(now);

  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)).toISOString();
}

export async function getLessonVideoMonth(organizationId: string): Promise<LessonVideoMonth> {
  const effective = await getEffectiveOrgLimits(organizationId);
  const now = new Date();
  const used = await countLessonVideoUses(periodAt(now, effective));
  const limit = env.PUBLIC_IS_SELFHOSTED === 'true' ? Number.POSITIVE_INFINITY : effective.limits.lessonVideos.limit;

  const usage = toResourceUsage(used, limit);
  const resetsAt = nextMonthStart(now);

  return { ...usage, resetsAt };
}

function toLimitError(limit: number, now: Date): AppError {
  if (limit <= 0) {
    return new AppError('Your plan does not include Video Maker.', ErrorCodes.UPGRADE_REQUIRED, 403, 'lessonVideos');
  }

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
  /** Ends the hold, and gives the place back when no new video came of it. */
  settle: () => Promise<void>;
}

/**
 * Holds a place for one new video, before anything is paid for. Requests of one account take turns, so two cannot both
 * get the last place or make the same lesson's video in one language, and the time that picks the month is also the
 * place's own. The place is renewed until it is settled. A self-hosted instance has no monthly limit.
 * @throws AppError 409 LESSON_VIDEO_IN_PROGRESS while another request makes the lesson's video in this language,
 * 403 UPGRADE_REQUIRED when the plan has no Video Maker, 403 LESSON_VIDEO_MONTHLY_LIMIT when it is used up
 */
export async function holdLessonVideoUse(video: {
  organizationId: string;
  lessonId: string;
  language: string;
}): Promise<HeldLessonVideoUse> {
  const { organizationId, lessonId, language } = video;
  const useId = await db.transaction(async (tx) => {
    await lockAccountRoot(organizationId, tx);

    const effective = await getEffectiveOrgLimits(organizationId, tx);
    const now = new Date();
    const staleBefore = staleBeforeAt(now);
    const beingMade = await listVideosBeingMade({ organizationId, lessonIds: [lessonId], staleBefore }, tx);

    if (beingMade.some((other) => other.language === language)) {
      throw new AppError('This video is already being made.', ErrorCodes.LESSON_VIDEO_IN_PROGRESS, 409);
    }

    if (env.PUBLIC_IS_SELFHOSTED !== 'true') await requireRoom(organizationId, effective, now, tx);

    const { accountRootId } = effective;

    return insertLessonVideoUse({ accountRootId, organizationId, lessonId, language, startedAt: now }, tx);
  });

  const renewing = setInterval(() => {
    renewLessonVideoUse(useId, new Date()).catch((error) =>
      console.error('lesson-video: renewing a place in the monthly limit failed', error)
    );
  }, PLACE_RENEWAL_MS);
  renewing.unref();

  return {
    useId,
    settle: async () => {
      clearInterval(renewing);
      await releaseLessonVideoUse(useId).catch((error) =>
        console.error('lesson-video: giving back a place in the monthly limit failed', error)
      );
    }
  };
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

  capturePlanLimitReached({
    orgId: organizationId,
    limitType: 'lesson_videos',
    plan: effective.planName,
    limit,
    current: used,
    blocked: true
  });

  throw toLimitError(limit, now);
}
