import { env } from '@cio/core/config/env';
import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';

import { getLessonVideoAccountLimits, type LessonVideoQuestionLimits } from './config';

const SELF_HOSTED_LIMITS: LessonVideoQuestionLimits = { answers: 4_000, unanswered: 4_000, videos: 500 };

export interface LessonVideoAccountQuestionLimits {
  accountRootId: string;
  /** False when the account's plan has no Dig deeper. */
  isIncluded: boolean;
  limits: LessonVideoQuestionLimits;
}

/**
 * What an organization's whole account can use in a month: its plan with add-ons and overrides, or less where the
 * environment sets a lower number. A self-hosted instance has no plans, so only the environment counts there.
 */
export async function getAccountQuestionLimits(organizationId: string): Promise<LessonVideoAccountQuestionLimits> {
  const effective = await getEffectiveOrgLimits(organizationId);
  const { accountRootId } = effective;

  if (env.PUBLIC_IS_SELFHOSTED === 'true') {
    const limits = getLessonVideoAccountLimits(SELF_HOSTED_LIMITS);

    return { accountRootId, isIncluded: true, limits };
  }

  const answers = effective.limits.lessonVideoAnswers.limit;
  const videos = effective.limits.lessonVideoFollowUps.limit;
  const plan: LessonVideoQuestionLimits = { answers, unanswered: answers, videos };
  const allowed = getLessonVideoAccountLimits(plan);
  const limits = {
    answers: Math.min(plan.answers, allowed.answers),
    unanswered: Math.min(plan.unanswered, allowed.unanswered),
    videos: Math.min(plan.videos, allowed.videos)
  };

  return { accountRootId, isIncluded: answers > 0, limits };
}
