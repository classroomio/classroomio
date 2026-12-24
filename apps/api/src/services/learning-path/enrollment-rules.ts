import { AppError, ErrorCodes, throwAsInternal } from '@api/utils/errors';
import { db } from '@cio/db/drizzle';
import { getCohortById } from '@cio/db/queries/cohort';
import {
  countMembersOnlyThroughRule,
  createEnrollmentRule,
  getEnrollmentRule,
  listEnrollmentRules,
  lockCohortEnrollmentRules,
  removeEnrollmentRule
} from '@cio/db/queries/learning-path';
import { ROLE } from '@cio/utils/constants';
import type { TAddLearningPathEnrollmentRule } from '@cio/utils/validation/learning-path';

import { assertCanManageLearningPath, resolveLearningPath } from './learning-path';
import { scheduleEnrollmentRuleSync } from './progress-sync-jobs';

/** A path's enrolled groups, each with how many members it holds and how many hold only it. */
export async function listPathEnrollmentRulesService(
  pathId: string,
  userId: string,
  orgRoles?: Record<string, number>
) {
  try {
    const path = await resolveLearningPath(pathId);
    await assertCanManageLearningPath(path, userId, orgRoles);

    const rules = await listEnrollmentRules(path.id);
    const exclusiveCounts = await Promise.all(rules.map((rule) => countMembersOnlyThroughRule(rule.id)));

    return rules.map((rule, index) => ({ ...rule, exclusiveMemberCount: exclusiveCounts[index] }));
  } catch (error) {
    throwAsInternal(error, 'Failed to list learning path groups');
  }
}

/**
 * Enrols a group in a path and starts the backfill in the background. "All learners" touches every
 * student in the org, so only org admins may add it; the cohort must belong to the path's org.
 */
export async function addPathEnrollmentRuleService(
  pathId: string,
  payload: TAddLearningPathEnrollmentRule,
  userId: string,
  orgRoles?: Record<string, number>
) {
  try {
    const path = await resolveLearningPath(pathId);
    await assertCanManageLearningPath(path, userId, orgRoles);

    if (payload.kind === 'ALL_LEARNERS' && orgRoles?.[path.organizationId] !== ROLE.ADMIN) {
      throw new AppError('Only organization admins can enrol all learners', ErrorCodes.UNAUTHORIZED, 403);
    }

    const cohortId = payload.cohortId;
    let rule: Awaited<ReturnType<typeof createEnrollmentRule>>;

    if (cohortId) {
      rule = await db.transaction(async (tx) => {
        await lockCohortEnrollmentRules(cohortId, tx);

        const cohort = await getCohortById(cohortId, tx);

        if (!cohort || cohort.organizationId !== path.organizationId) {
          throw new AppError('Cohort not found', ErrorCodes.NOT_FOUND, 404, 'cohortId');
        }

        const newRule = {
          learningPathId: path.id,
          kind: payload.kind,
          cohortId,
          sendWelcomeEmail: payload.sendWelcomeEmail ?? payload.kind === 'COHORT',
          createdByProfileId: userId
        };

        return createEnrollmentRule(newRule, tx);
      });
    } else {
      const newRule = {
        learningPathId: path.id,
        kind: payload.kind,
        cohortId: null,
        sendWelcomeEmail: payload.sendWelcomeEmail ?? payload.kind === 'COHORT',
        createdByProfileId: userId
      };

      rule = await createEnrollmentRule(newRule);
    }

    if (!rule) {
      throw new AppError(
        'This group is already enrolled in the learning path',
        ErrorCodes.LEARNING_PATH_ENROLLMENT_RULE_EXISTS,
        409
      );
    }

    scheduleEnrollmentRuleSync({ ruleId: rule.id });

    return rule;
  } catch (error) {
    throwAsInternal(error, 'Failed to enrol the group');
  }
}

/**
 * Removes a group from a path. In the background, people with no other way in leave the path;
 * everyone else keeps it.
 */
export async function removePathEnrollmentRuleService(
  pathId: string,
  ruleId: string,
  userId: string,
  orgRoles?: Record<string, number>
) {
  try {
    const path = await resolveLearningPath(pathId);
    await assertCanManageLearningPath(path, userId, orgRoles);

    const rule = await getEnrollmentRule(path.id, ruleId);
    if (!rule) {
      throw new AppError('Group not found', ErrorCodes.LEARNING_PATH_ENROLLMENT_RULE_NOT_FOUND, 404);
    }

    if (rule.kind === 'ALL_LEARNERS' && orgRoles?.[path.organizationId] !== ROLE.ADMIN) {
      throw new AppError('Only organization admins can remove all learners', ErrorCodes.UNAUTHORIZED, 403);
    }

    const removed = await removeEnrollmentRule(rule.id);
    if (!removed) {
      throw new AppError('Group not found', ErrorCodes.LEARNING_PATH_ENROLLMENT_RULE_NOT_FOUND, 404);
    }

    scheduleEnrollmentRuleSync({ removedRule: { id: removed.id, learningPathId: removed.learningPathId } });

    return removed;
  } catch (error) {
    throwAsInternal(error, 'Failed to remove the group');
  }
}
