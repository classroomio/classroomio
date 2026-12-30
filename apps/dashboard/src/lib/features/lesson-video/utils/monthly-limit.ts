import { get } from 'svelte/store';
import { getLowestPlanWithLimit, isResourceLimitReached, PLAN_NAMES, type PlanLimitResource } from '@cio/utils/plans';

import { locale, t } from '$lib/utils/functions/translations';
import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';

import type { LessonVideoMonth } from './types';

/** The day a new month starts for the account. Months start in UTC, so the day is not moved to the viewer's time zone. */
export function formatResetDate(resetsAt: string): string {
  return new Intl.DateTimeFormat(get(locale), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(resetsAt)
  );
}

/** The name of the cheapest plan that includes any of `resource`, for an upgrade message. */
export function lowestPlanNameWith(resource: PlanLimitResource): string {
  const planName = getLowestPlanWithLimit(resource) ?? '';

  return PLAN_NAMES[planName] ?? planName;
}

export function isLessonVideoLimitReached(month: LessonVideoMonth | undefined): month is LessonVideoMonth {
  return isResourceLimitReached(month);
}

/** How many videos there are, for an account that has a number: "1 free video left" or "3 of 25 videos this month". */
export function videosLeftText(month: LessonVideoMonth | undefined): string | undefined {
  if (!month?.limit) return undefined;

  const { used, limit, trial } = month;
  if (!trial) return t.get('lesson_video.limit.count', { used, limit });
  if (used >= limit) return undefined;

  return used === 0 ? t.get('lesson_video.trial.all_left', { count: limit }) : t.get('lesson_video.trial.one_left');
}

function usedUpText({ limit, resetsAt, trial }: LessonVideoMonth): string {
  if (trial)
    return t.get('lesson_video.trial.used_up_body', { count: limit, plan: lowestPlanNameWith('lessonVideos') });

  return t.get('lesson_video.limit.used_up_body', { limit, date: formatResetDate(resetsAt) });
}

/** Why a longer text cannot be a free video. */
export function textTooLongText(month: LessonVideoMonth | undefined, textLength: number | undefined) {
  const maxTextLength = month?.trial?.maxTextLength;
  if (!maxTextLength || !textLength || textLength <= maxTextLength) return undefined;

  return t.get('lesson_video.trial.too_long', {
    count: textLength.toLocaleString(),
    limit: maxTextLength.toLocaleString()
  });
}

/** The plain reason why no new video can be made now, as far as the last read tells. */
export function whyNoNewVideo(month: LessonVideoMonth | undefined, textLength?: number): string | undefined {
  if (isLessonVideoLimitReached(month)) return usedUpText(month);
  if (month?.trial && !month.trial.isEmailVerified) return t.get('lesson_video.trial.verify_email');
  if (textLength === 0) return t.get('lesson_video.state.no_text');

  return textTooLongText(month, textLength);
}

/**
 * Says that the videos are used up, with the way to more of them.
 * @returns true when there is no room and the prompt is showing
 */
export function showLessonVideoLimit(month: LessonVideoMonth | undefined): boolean {
  if (!isLessonVideoLimitReached(month)) return false;

  openLimitReachedPrompt('lessonVideos', {
    title: t.get(month.trial ? 'lesson_video.trial.used_up_title' : 'limit_reached.title.lessonVideos'),
    body: usedUpText(month)
  });

  return true;
}
