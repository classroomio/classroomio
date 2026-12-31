import { type DbOrTxClient, db } from '@cio/db/drizzle';
import { countAccountCourses, lockAccountRoot } from '@cio/db/queries/limits';
import { AppError, ErrorCodes } from '@cio/utils/errors';

import { env } from '../../config/env';
import { capturePlanLimitReached } from '../posthog';
import { getEffectiveOrgLimits } from '../organization/effective-limits';

/**
 * Throws `UPGRADE_REQUIRED` (403, field `courses`) when creating `additionalCourses` more would take the account past
 * its effective course limit. Counts courses across the parent organization and its academies, excluding templates.
 * Locks the account root, so call it in the same transaction that inserts the course.
 */
export async function assertCourseCapacityOrThrow(
  orgId: string,
  additionalCourses: number,
  dbClient: DbOrTxClient = db
): Promise<void> {
  if (additionalCourses <= 0) return;
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return;

  await lockAccountRoot(orgId, dbClient);

  const effective = await getEffectiveOrgLimits(orgId, dbClient);
  const limit = effective.limits.courses.limit;

  if (!Number.isFinite(limit)) return;

  const used = await countAccountCourses(effective.accountOrgIds, dbClient);

  if (used + additionalCourses <= limit) return;

  capturePlanLimitReached({
    orgId,
    limitType: 'courses',
    plan: effective.planName,
    limit,
    current: used,
    blocked: true
  });

  throw new AppError(
    `Your plan includes ${limit} course${limit === 1 ? '' : 's'}. Upgrade to create more.`,
    ErrorCodes.UPGRADE_REQUIRED,
    403,
    'courses'
  );
}
