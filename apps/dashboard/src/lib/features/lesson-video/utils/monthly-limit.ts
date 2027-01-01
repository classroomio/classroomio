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

/** How many videos there are, for an account that has a number: "1 free video left" or "3 of 25 videos this month". */
export function videosLeftText(month: LessonVideoMonth | undefined): string | undefined {
  if (!month?.limit || month.hasCredits === false) return undefined;

  const { used, limit, trial } = month;
  if (trial && !trial.hasTriesLeft) return undefined;
  if (!trial) return t.get('lesson_video.limit.count', { used, limit });
  if (used >= limit) return undefined;

  return used === 0 ? t.get('lesson_video.trial.all_left', { count: limit }) : t.get('lesson_video.trial.one_left');
}

/** No video is left, or a free one has failed too often to try again. */
function isUsedUp(month: LessonVideoMonth): boolean {
  return isResourceLimitReached(month) || month.trial?.hasTriesLeft === false;
}

function usedUpText(month: LessonVideoMonth): string {
  const { limit, resetsAt, trial } = month;
  const plan = lowestPlanNameWith('lessonVideos');
  if (trial && !isResourceLimitReached(month)) return t.get('lesson_video.trial.tries_used_up_body', { plan });
  if (trial) return t.get('lesson_video.trial.used_up_body', { count: limit, plan });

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
  if (month && isUsedUp(month)) return usedUpText(month);
  if (month?.hasCredits === false)
    return t.get('lesson_video.credits.used_up', { date: formatResetDate(month.resetsAt) });
  if (month?.trial && !month.trial.isEmailVerified) return t.get('lesson_video.trial.verify_email');
  if (textLength === 0) return t.get('lesson_video.state.no_text');

  return textTooLongText(month, textLength);
}

/**
 * Says that the account has no AI credits, with the way to more of them.
 * @returns true when it has none and the prompt is showing
 */
export function showOutOfCredits(month: LessonVideoMonth | undefined): boolean {
  if (month?.hasCredits !== false) return false;

  openLimitReachedPrompt('aiTokens');

  return true;
}

/**
 * Shows the way to more AI credits after the server refused for want of them.
 * @returns the reason when some credits are left but too few, and nothing when they are used up
 */
export function showCreditsRefusal(month: LessonVideoMonth | undefined): string | undefined {
  if (!month?.hasCredits) {
    openLimitReachedPrompt('aiTokens');

    return undefined;
  }

  const title = t.get('lesson_video.credits.too_few');
  const body = t.get('lesson_video.credits.too_few_body', { date: formatResetDate(month.resetsAt) });
  openLimitReachedPrompt('aiTokens', { title, body });

  return title;
}

/**
 * Says that the videos are used up, with the way to more of them.
 * @returns true when there is no room and the prompt is showing
 */
export function showLessonVideoLimit(month: LessonVideoMonth | undefined): boolean {
  if (!month || !isUsedUp(month)) return false;

  openLimitReachedPrompt('lessonVideos', {
    title: t.get(month.trial ? 'lesson_video.trial.used_up_title' : 'limit_reached.title.lessonVideos'),
    body: usedUpText(month)
  });

  return true;
}
