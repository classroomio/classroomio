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

/**
 * Says why no new video can be made this month: the plan has no Video Maker, or its videos are used up.
 * @returns true when there is no room and the prompt is showing
 */
export function showLessonVideoLimit(month: LessonVideoMonth | undefined): boolean {
  if (!isLessonVideoLimitReached(month)) return false;

  if (month.limit === 0) {
    openLimitReachedPrompt('lessonVideos', {
      title: t.get('lesson_video.limit.not_included_title'),
      body: t.get('lesson_video.limit.not_included_body', { plan: lowestPlanNameWith('lessonVideos') })
    });

    return true;
  }

  openLimitReachedPrompt('lessonVideos', {
    title: t.get('limit_reached.title.lessonVideos'),
    body: t.get('lesson_video.limit.used_up_body', {
      limit: month.limit,
      date: formatResetDate(month.resetsAt)
    })
  });

  return true;
}
