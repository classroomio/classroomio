import { env } from '@cio/core/config/env';
import { getEffectiveOrgLimits, type EffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { capturePlanLimitReached } from '@cio/core/services/posthog';
import { db } from '@cio/db/drizzle';
import {
  countLessonVideoUses,
  insertLessonVideoUse,
  releaseLessonVideoUse,
  type LessonVideoUsePeriod
} from '@cio/db/queries/lesson-video-ref';
import { lockAccountRoot } from '@cio/db/queries/limits';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';
import { toResourceUsage, type ResourceUsage } from '@cio/utils/plans';

/** Longer than any generation runs, so only a request that died leaves a place held for this long. */
const HELD_PLACE_TIMEOUT_MS = 30 * 60_000;

/** An account's new videos this month. A `limit` of null is unlimited, and 0 means the plan has no Video Maker. */
export type LessonVideoMonth = ResourceUsage & { resetsAt: string };

function periodAt(now: Date, { accountRootId, accountOrgIds }: EffectiveOrgLimits): LessonVideoUsePeriod {
  const since = startOfCurrentMonthUtc(now);
  const staleBefore = new Date(now.getTime() - HELD_PLACE_TIMEOUT_MS);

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

/**
 * Holds a place for one new video in the account's monthly limit, before anything is paid for. Requests of one account
 * take turns, so two cannot both get the last place, and the time that picks the month is also the place's own. A repeat
 * of a request that is still running gets the same video from the service, so it shares that request's place. Returns
 * null where nothing is limited.
 * @throws AppError 403 UPGRADE_REQUIRED when the plan has no Video Maker, 403 LESSON_VIDEO_MONTHLY_LIMIT when it is used up
 */
export async function holdLessonVideoUse(organizationId: string, requestKey: string): Promise<string | null> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return null;

  return db.transaction(async (tx) => {
    await lockAccountRoot(organizationId, tx);

    const effective = await getEffectiveOrgLimits(organizationId, tx);
    const limit = effective.limits.lessonVideos.limit;
    const now = new Date();
    const used = await countLessonVideoUses(periodAt(now, effective), tx, requestKey);

    if (used >= limit) {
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

    const { accountRootId } = effective;

    return insertLessonVideoUse({ accountRootId, organizationId, requestKey, startedAt: now }, tx);
  });
}

/** Gives the place back when no new video came of it. One that cannot be given back stops counting by itself. */
export async function settleLessonVideoUse(useId: string | null): Promise<void> {
  if (!useId) return;

  await releaseLessonVideoUse(useId).catch((error) =>
    console.error('lesson-video: giving back a place in the monthly limit failed', error)
  );
}
