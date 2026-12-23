import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  countLiveMemberSources,
  getLinkedCourseIdsInPath,
  getLearningPathById,
  getMemberByPathAndProfile,
  getEnrollmentRule,
  listLiveEnrollmentRules,
  listRemovedEnrollmentRulesWithLiveSources,
  lockLearningPathMemberSources,
  isRuleTargetProfile,
  listRuleMemberProfileIdsMissingCompliance,
  listRuleMembers,
  listRuleMembersToRevoke,
  listRuleProfilesToEnroll,
  removeMember,
  revokeLearningPathGrants,
  revokeRuleMemberSource,
  type TLiveEnrollmentRule
} from '@cio/db/queries/learning-path';
import { getOrganizationById } from '@cio/db/queries/organization';
import type { TLearningPath, TOrganization } from '@cio/db/types';
import { buildEmailBranding, buildEmailFromName } from '@cio/email';
import { ROLE } from '@cio/utils/constants';

import { assertBulkStudentCapacity, ensureBulkComplianceRecords } from './bulk-enroll';
import { enrollProfileCore, EnrollmentRuleRemovedError } from './enroll-profile-core';
import { mapWithConcurrency } from './fanout';
import { buildLearningPathLoginUrl } from './path-invite-utils';
import { syncLearningPathMembersProgress } from './progress-sync';
import { enqueueWorkerTemplateEmail } from './template-email';

const RULE_ENROLL_PAGE_SIZE = 200;
const RULE_ENROLL_CONCURRENCY = 5;

export interface TEnrollmentRuleSyncResult {
  enrolled: number;
  revoked: number;
  removed: number;
  failed: number;
}

const EMPTY_RESULT: TEnrollmentRuleSyncResult = { enrolled: 0, revoked: 0, removed: 0, failed: 0 };

function addResults(left: TEnrollmentRuleSyncResult, right: TEnrollmentRuleSyncResult): TEnrollmentRuleSyncResult {
  return {
    enrolled: left.enrolled + right.enrolled,
    revoked: left.revoked + right.revoked,
    removed: left.removed + right.removed,
    failed: left.failed + right.failed
  };
}

async function sendRuleWelcomeEmail(
  path: TLearningPath,
  organization: TOrganization,
  target: { profileId: string; email: string | null }
): Promise<void> {
  if (!target.email) return;

  await enqueueWorkerTemplateEmail('studentLearningPathWelcome', {
    to: target.email,
    fields: {
      orgName: organization.name,
      learningPathName: path.name || 'Learning path',
      loginUrl: buildLearningPathLoginUrl(organization, path),
      customMessage: path.welcomeEmailMessage ?? undefined,
      branding: buildEmailBranding(organization)
    },
    from: buildEmailFromName(`${organization.name} (via ClassroomIO.com)`),
    idempotencyKey: `learning-path-rule-welcome:${path.id}:${target.profileId}`,
    preference: { organizationId: organization.id, recipientProfileId: target.profileId }
  });
}

/** Enrols everyone the rule targets who is not in yet, as a student holding the rule's source. */
async function enrollRuleTargets(
  rule: TLiveEnrollmentRule,
  path: TLearningPath,
  organization: TOrganization
): Promise<{ enrolledProfileIds: string[]; failed: number; ruleRemoved: boolean }> {
  const enrolledProfileIds: string[] = [];
  let failed = 0;
  let ruleRemoved = false;
  let afterProfileId: string | null = null;

  while (!ruleRemoved) {
    if (!(await getEnrollmentRule(path.id, rule.id))) {
      ruleRemoved = true;
      break;
    }

    const targets = await listRuleProfilesToEnroll(rule, { afterProfileId, limit: RULE_ENROLL_PAGE_SIZE });
    if (targets.length === 0) break;

    await mapWithConcurrency(targets, RULE_ENROLL_CONCURRENCY, async (target) => {
      try {
        const isFreshJoin = !(await getMemberByPathAndProfile(path.id, target.profileId));

        const member = await db.transaction((tx) =>
          enrollProfileCore(
            path,
            { profileId: target.profileId, email: target.email, roleId: ROLE.STUDENT, source: 'RULE', ruleId: rule.id },
            tx,
            assertBulkStudentCapacity
          )
        );

        if (!member) return;

        enrolledProfileIds.push(target.profileId);

        if (isFreshJoin && rule.sendWelcomeEmail) {
          await sendRuleWelcomeEmail(path, organization, target);
        }
      } catch (error) {
        if (error instanceof EnrollmentRuleRemovedError) {
          ruleRemoved = true;
          return;
        }

        failed += 1;
        console.error('enrollRuleTargets error', { ruleId: rule.id, profileId: target.profileId }, error);
      }
    });

    if (ruleRemoved) break;

    afterProfileId = targets[targets.length - 1].profileId;
  }

  return { enrolledProfileIds, failed, ruleRemoved };
}

/**
 * Revokes the rule's source from the given members; a member left with no live source leaves the
 * path and loses its course grants, exactly like a direct removal.
 */
async function revokeRuleSources(
  rule: Pick<TLiveEnrollmentRule, 'id' | 'learningPathId'>,
  members: Array<{ memberId: string; profileId: string }>,
  liveRule?: TLiveEnrollmentRule,
  dbClient: DbOrTxClient = db
): Promise<Pick<TEnrollmentRuleSyncResult, 'revoked' | 'removed' | 'failed'>> {
  const result = { revoked: 0, removed: 0, failed: 0 };

  for (const member of members) {
    try {
      const revokeMember = async (tx: DbOrTxClient) => {
        await lockLearningPathMemberSources(rule.learningPathId, member.profileId, tx);

        if (liveRule && (await isRuleTargetProfile(liveRule, member.profileId, tx))) {
          return { revoked: false, removed: false };
        }

        await revokeRuleMemberSource(member.memberId, rule.id, tx);

        if ((await countLiveMemberSources(member.memberId, tx)) > 0) return { revoked: true, removed: false };

        await removeMember(member.memberId, tx);
        await revokeLearningPathGrants(rule.learningPathId, member.profileId, tx);

        return { revoked: true, removed: true };
      };
      const outcome = dbClient === db ? await db.transaction(revokeMember) : await revokeMember(dbClient);

      if (outcome.revoked) result.revoked += 1;
      if (outcome.removed) result.removed += 1;
    } catch (error) {
      result.failed += 1;
      console.error('revokeRuleSources error', { ruleId: rule.id, memberId: member.memberId }, error);
    }
  }

  return result;
}

/**
 * Brings one rule's members in line with its group: enrols newcomers, revokes people who left.
 * Idempotent; safe to run on every membership change and on a schedule.
 */
export async function syncEnrollmentRule(rule: TLiveEnrollmentRule): Promise<TEnrollmentRuleSyncResult> {
  const path = await getLearningPathById(rule.learningPathId);
  const organization = path ? await getOrganizationById(path.organizationId) : null;
  if (!path || !organization) return EMPTY_RESULT;

  const { enrolledProfileIds, failed: enrollFailed, ruleRemoved } = await enrollRuleTargets(rule, path, organization);

  if (ruleRemoved) {
    return { enrolled: enrolledProfileIds.length, revoked: 0, removed: 0, failed: enrollFailed };
  }

  const leavers = await listRuleMembersToRevoke(rule);
  const revoked = await revokeRuleSources(rule, leavers, rule);

  let complianceFailed = false;

  try {
    const missingProfileIds = await listRuleMemberProfileIdsMissingCompliance(rule.id, path.id);
    const complianceProfileIds = [...new Set([...enrolledProfileIds, ...missingProfileIds])];

    if (complianceProfileIds.length > 0) {
      const courseIds = await getLinkedCourseIdsInPath(path.id);
      await ensureBulkComplianceRecords(courseIds, complianceProfileIds);
    }
  } catch (error) {
    complianceFailed = true;
    console.error('syncEnrollmentRule compliance error', { ruleId: rule.id }, error);
  }

  if (enrolledProfileIds.length > 0) {
    await syncLearningPathMembersProgress({ pathId: path.id, profileIds: enrolledProfileIds });
  }

  return {
    enrolled: enrolledProfileIds.length,
    revoked: revoked.revoked,
    removed: revoked.removed,
    failed: enrollFailed + revoked.failed + (complianceFailed ? 1 : 0)
  };
}

/**
 * Syncs every live rule matching the filter: one rule, a path's rules, a cohort's rules or an
 * org's rules. With no filter, every live rule. One rule's failure never stops the rest.
 */
export async function syncEnrollmentRules(
  filter: { ruleId?: string; learningPathId?: string; cohortId?: string; organizationId?: string } = {}
): Promise<TEnrollmentRuleSyncResult> {
  const rules = await listLiveEnrollmentRules(filter);
  let total = EMPTY_RESULT;

  for (const rule of rules) {
    try {
      total = addResults(total, await syncEnrollmentRule(rule));
    } catch (error) {
      total = addResults(total, { ...EMPTY_RESULT, failed: 1 });
      console.error('syncEnrollmentRules error', { ruleId: rule.id }, error);
    }
  }

  const isUnfilteredSweep = !filter.ruleId && !filter.learningPathId && !filter.cohortId && !filter.organizationId;

  if (isUnfilteredSweep) {
    const removedRules = await listRemovedEnrollmentRulesWithLiveSources();

    for (const rule of removedRules) {
      try {
        total = addResults(total, await revokeRemovedEnrollmentRule(rule));
      } catch (error) {
        total = addResults(total, { ...EMPTY_RESULT, failed: 1 });
        console.error('syncEnrollmentRules removed-rule cleanup error', { ruleId: rule.id }, error);
      }
    }
  }

  return total;
}

/** Revokes a removed rule's source from every member it enrolled. */
export async function revokeRemovedEnrollmentRule(
  rule: { id: string; learningPathId: string },
  dbClient: DbOrTxClient = db
): Promise<TEnrollmentRuleSyncResult> {
  const members = await listRuleMembers(rule.id, dbClient);
  const revoked = await revokeRuleSources(rule, members, undefined, dbClient);

  if (revoked.failed > 0) {
    throw new Error(`Failed to revoke enrollment rule ${rule.id} from ${revoked.failed} member(s)`);
  }

  return { enrolled: 0, ...revoked };
}
