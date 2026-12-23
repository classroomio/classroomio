import { and, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import { ROLE } from '@cio/utils/constants';

import * as schema from '../../schema';
import type {
  TLearningPathEnrollmentRule,
  TLearningPathEnrollmentRuleKind,
  TLearningPathMemberSourceKind,
  TNewLearningPathEnrollmentRule
} from '../../types';

export interface TLearningPathEnrollmentRuleItem {
  id: string;
  learningPathId: string;
  kind: TLearningPathEnrollmentRuleKind;
  cohortId: string | null;
  cohortName: string | null;
  sendWelcomeEmail: boolean;
  createdAt: string;
  createdByProfileId: string | null;
  /** Live members this rule enrols, including ones enrolled another way too. */
  memberCount: number;
}

export async function lockLiveEnrollmentRuleForShare(ruleId: string, dbClient: DbOrTxClient): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ id: schema.learningPathEnrollmentRule.id })
      .from(schema.learningPathEnrollmentRule)
      .where(and(eq(schema.learningPathEnrollmentRule.id, ruleId), isNull(schema.learningPathEnrollmentRule.removedAt)))
      .limit(1)
      .for('share');

    return Boolean(row);
  } catch (error) {
    console.error('lockLiveEnrollmentRuleForShare error:', error);
    throw new Error(`Failed to lock enrollment rule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Serializes enrollment-rule creation against cohort deletion for one cohort; released at commit. */
export async function lockCohortEnrollmentRules(cohortId: string, dbClient: DbOrTxClient): Promise<void> {
  try {
    await dbClient.execute(sql`select pg_advisory_xact_lock(hashtext(${`learning-path-cohort-rules:${cohortId}`}))`);
  } catch (error) {
    console.error('lockCohortEnrollmentRules error:', error);
    throw new Error(
      `Failed to lock cohort enrollment rules: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TLiveEnrollmentRule extends TLearningPathEnrollmentRule {
  organizationId: string;
  sequentialUnlock: boolean;
}

function liveRuleMemberCountSql(ruleId: SQL): SQL<number> {
  return sql<number>`(
    SELECT COUNT(*)::int
    FROM ${schema.learningPathMemberSource} source
    JOIN ${schema.learningPathMember} member ON member.id = source.learning_path_member_id
    WHERE source.rule_id = ${ruleId} AND source.revoked_at IS NULL AND member.removed_at IS NULL
  )`;
}

/** A path's live enrollment rules, newest first, with cohort names and member counts. */
export async function listEnrollmentRules(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathEnrollmentRuleItem[]> {
  try {
    const rows = await dbClient
      .select({
        id: schema.learningPathEnrollmentRule.id,
        learningPathId: schema.learningPathEnrollmentRule.learningPathId,
        kind: schema.learningPathEnrollmentRule.kind,
        cohortId: schema.learningPathEnrollmentRule.cohortId,
        cohortName: schema.cohort.name,
        sendWelcomeEmail: schema.learningPathEnrollmentRule.sendWelcomeEmail,
        createdAt: schema.learningPathEnrollmentRule.createdAt,
        createdByProfileId: schema.learningPathEnrollmentRule.createdByProfileId,
        memberCount: liveRuleMemberCountSql(sql`${schema.learningPathEnrollmentRule.id}`)
      })
      .from(schema.learningPathEnrollmentRule)
      .leftJoin(schema.cohort, eq(schema.cohort.id, schema.learningPathEnrollmentRule.cohortId))
      .where(
        and(
          eq(schema.learningPathEnrollmentRule.learningPathId, learningPathId),
          isNull(schema.learningPathEnrollmentRule.removedAt)
        )
      )
      .orderBy(desc(schema.learningPathEnrollmentRule.createdAt));

    return rows.map((row) => ({ ...row, memberCount: Number(row.memberCount ?? 0) }));
  } catch (error) {
    console.error('listEnrollmentRules error:', error);
    throw new Error(`Failed to list enrollment rules: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** A live rule of a path, or null. */
export async function getEnrollmentRule(
  learningPathId: string,
  ruleId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathEnrollmentRule | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.learningPathEnrollmentRule)
      .where(
        and(
          eq(schema.learningPathEnrollmentRule.id, ruleId),
          eq(schema.learningPathEnrollmentRule.learningPathId, learningPathId),
          isNull(schema.learningPathEnrollmentRule.removedAt)
        )
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getEnrollmentRule error:', error);
    throw new Error(`Failed to get enrollment rule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Creates a rule; returns null when the path already has a live rule for the same group. */
export async function createEnrollmentRule(
  values: TNewLearningPathEnrollmentRule,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathEnrollmentRule | null> {
  try {
    const [row] = await dbClient
      .insert(schema.learningPathEnrollmentRule)
      .values(values)
      .onConflictDoNothing()
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('createEnrollmentRule error:', error);
    throw new Error(`Failed to create enrollment rule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Soft-removes a rule. Returns the removed row, or null when it was not live. */
export async function removeEnrollmentRule(
  ruleId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathEnrollmentRule | null> {
  try {
    const [row] = await dbClient
      .update(schema.learningPathEnrollmentRule)
      .set({ removedAt: new Date().toISOString() })
      .where(and(eq(schema.learningPathEnrollmentRule.id, ruleId), isNull(schema.learningPathEnrollmentRule.removedAt)))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('removeEnrollmentRule error:', error);
    throw new Error(`Failed to remove enrollment rule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Live rules on active paths, narrowed to one rule, one path, one cohort's rules or one org's
 * rules (all-learners rules plus cohort rules of that org's paths).
 */
export async function listLiveEnrollmentRules(
  filter: { ruleId?: string; learningPathId?: string; cohortId?: string; organizationId?: string },
  dbClient: DbOrTxClient = db
): Promise<TLiveEnrollmentRule[]> {
  try {
    const conditions = [isNull(schema.learningPathEnrollmentRule.removedAt), eq(schema.learningPath.status, 'ACTIVE')];

    if (filter.ruleId) conditions.push(eq(schema.learningPathEnrollmentRule.id, filter.ruleId));
    if (filter.learningPathId)
      conditions.push(eq(schema.learningPathEnrollmentRule.learningPathId, filter.learningPathId));
    if (filter.cohortId) conditions.push(eq(schema.learningPathEnrollmentRule.cohortId, filter.cohortId));
    if (filter.organizationId) conditions.push(eq(schema.learningPath.organizationId, filter.organizationId));

    const rows = await dbClient
      .select({
        rule: schema.learningPathEnrollmentRule,
        organizationId: schema.learningPath.organizationId,
        sequentialUnlock: schema.learningPath.sequentialUnlock
      })
      .from(schema.learningPathEnrollmentRule)
      .innerJoin(schema.learningPath, eq(schema.learningPath.id, schema.learningPathEnrollmentRule.learningPathId))
      .where(and(...conditions));

    return rows.map((row) => ({
      ...row.rule,
      organizationId: row.organizationId,
      sequentialUnlock: row.sequentialUnlock
    }));
  } catch (error) {
    console.error('listLiveEnrollmentRules error:', error);
    throw new Error(
      `Failed to list live enrollment rules: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Removed rules that still hold live sources on live members, so their revocation can be retried. */
export async function listRemovedEnrollmentRulesWithLiveSources(
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string; learningPathId: string }>> {
  try {
    const rows = await dbClient.execute<{ id: string; learning_path_id: string }>(sql`
      SELECT rule.id, rule.learning_path_id
      FROM ${schema.learningPathEnrollmentRule} rule
      WHERE rule.removed_at IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM ${schema.learningPathMemberSource} source
          JOIN ${schema.learningPathMember} member ON member.id = source.learning_path_member_id
          WHERE source.rule_id = rule.id AND source.revoked_at IS NULL AND member.removed_at IS NULL
        )
    `);

    return rows.map((row) => ({ id: row.id, learningPathId: row.learning_path_id }));
  } catch (error) {
    console.error('listRemovedEnrollmentRulesWithLiveSources error:', error);
    throw new Error(
      `Failed to list removed enrollment rules: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** A cohort's rules that are live, or removed but still holding live sources, for deleting the cohort. */
export async function listEnrollmentRulesByCohort(
  cohortId: string,
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string; learningPathId: string }>> {
  try {
    const rows = await dbClient.execute<{ id: string; learning_path_id: string }>(sql`
      SELECT rule.id, rule.learning_path_id
      FROM ${schema.learningPathEnrollmentRule} rule
      WHERE rule.cohort_id = ${cohortId}
        AND (
          rule.removed_at IS NULL
          OR EXISTS (
            SELECT 1
            FROM ${schema.learningPathMemberSource} source
            JOIN ${schema.learningPathMember} member ON member.id = source.learning_path_member_id
            WHERE source.rule_id = rule.id AND source.revoked_at IS NULL AND member.removed_at IS NULL
          )
        )
    `);

    return rows.map((row) => ({ id: row.id, learningPathId: row.learning_path_id }));
  } catch (error) {
    console.error('listEnrollmentRulesByCohort error:', error);
    throw new Error(
      `Failed to list cohort enrollment rules: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Profiles a rule covers: the cohort's students, or every student of the org whatever their status.
 * Revocation reads this full set, so deactivating or archiving someone does not churn their path
 * membership; enrolment adds only active org members (`listRuleProfilesToEnroll`).
 */
function ruleTargetProfilesSql(rule: TLiveEnrollmentRule): SQL {
  if (rule.kind === 'COHORT') {
    return sql`
      SELECT cm.profile_id
      FROM ${schema.cohortMember} cm
      WHERE cm.cohort_id = ${rule.cohortId} AND cm.role_id = ${ROLE.STUDENT} AND cm.profile_id IS NOT NULL
    `;
  }

  return sql`
    SELECT om.profile_id
    FROM ${schema.organizationmember} om
    WHERE om.organization_id = ${rule.organizationId}
      AND om.role_id = ${ROLE.STUDENT}
      AND om.profile_id IS NOT NULL
  `;
}

export interface TRuleEnrollmentTarget {
  profileId: string;
  email: string | null;
}

/**
 * Profiles the rule should enrol that are not yet live members holding this rule's source, after
 * `afterProfileId` in id order, up to `limit`. Deactivated and archived org members are skipped.
 * Rule-enrolled people join as students, so path tutors are left alone.
 */
export async function listRuleProfilesToEnroll(
  rule: TLiveEnrollmentRule,
  { afterProfileId, limit }: { afterProfileId: string | null; limit: number },
  dbClient: DbOrTxClient = db
): Promise<TRuleEnrollmentTarget[]> {
  try {
    const rows = await dbClient.execute<{ profile_id: string; email: string | null }>(sql`
      SELECT target.profile_id, p.email
      FROM (${ruleTargetProfilesSql(rule)}) target
      JOIN ${schema.profile} p ON p.id = target.profile_id
      WHERE NOT EXISTS (
        SELECT 1 FROM ${schema.organizationmember} om
        WHERE om.organization_id = ${rule.organizationId}
          AND om.profile_id = target.profile_id
          AND om.status <> 'ACTIVE'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM ${schema.learningPathMember} member
        JOIN ${schema.learningPathMemberSource} source
          ON source.learning_path_member_id = member.id AND source.rule_id = ${rule.id} AND source.revoked_at IS NULL
        WHERE member.learning_path_id = ${rule.learningPathId}
          AND member.profile_id = target.profile_id
          AND member.removed_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM ${schema.learningPathMember} tutor
        WHERE tutor.learning_path_id = ${rule.learningPathId}
          AND tutor.profile_id = target.profile_id
          AND tutor.removed_at IS NULL
          AND tutor.role_id <> ${ROLE.STUDENT}
      )
      AND (${afterProfileId}::uuid IS NULL OR target.profile_id > ${afterProfileId}::uuid)
      ORDER BY target.profile_id
      LIMIT ${limit}
    `);

    return rows.map((row) => ({ profileId: row.profile_id, email: row.email }));
  } catch (error) {
    console.error('listRuleProfilesToEnroll error:', error);
    throw new Error(
      `Failed to list rule profiles to enroll: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Live members holding this rule's source who are no longer in the rule's group. */
export async function listRuleMembersToRevoke(
  rule: TLiveEnrollmentRule,
  dbClient: DbOrTxClient = db
): Promise<Array<{ memberId: string; profileId: string }>> {
  try {
    const rows = await dbClient.execute<{ member_id: string; profile_id: string }>(sql`
      SELECT member.id AS member_id, member.profile_id
      FROM ${schema.learningPathMemberSource} source
      JOIN ${schema.learningPathMember} member ON member.id = source.learning_path_member_id
      WHERE source.rule_id = ${rule.id}
        AND source.revoked_at IS NULL
        AND member.removed_at IS NULL
        AND member.profile_id NOT IN (${ruleTargetProfilesSql(rule)})
    `);

    return rows.map((row) => ({ memberId: row.member_id, profileId: row.profile_id }));
  } catch (error) {
    console.error('listRuleMembersToRevoke error:', error);
    throw new Error(
      `Failed to list rule members to revoke: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Whether the profile is still covered by the rule, read inside the caller's transaction. */
export async function isRuleTargetProfile(
  rule: TLiveEnrollmentRule,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const rows = await dbClient.execute<{ is_target: boolean }>(sql`
      SELECT EXISTS (SELECT 1 FROM (${ruleTargetProfilesSql(rule)}) target WHERE target.profile_id = ${profileId}) AS is_target
    `);

    return Boolean(rows[0]?.is_target);
  } catch (error) {
    console.error('isRuleTargetProfile error:', error);
    throw new Error(
      `Failed to check enrollment rule target: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Live members holding this rule's source who still miss a compliance record for a linked
 * compliance course, so a failed enrollment-time backfill can be retried by a later sync.
 */
export async function listRuleMemberProfileIdsMissingCompliance(
  ruleId: string,
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  try {
    const rows = await dbClient.execute<{ profile_id: string }>(sql`
      SELECT DISTINCT member.profile_id
      FROM ${schema.learningPathMemberSource} source
      JOIN ${schema.learningPathMember} member
        ON member.id = source.learning_path_member_id
       AND member.learning_path_id = ${learningPathId}
       AND member.removed_at IS NULL
       AND member.role_id = ${ROLE.STUDENT}
      JOIN ${schema.learningPathCourse} link
        ON link.learning_path_id = ${learningPathId} AND link.removed_at IS NULL
      JOIN ${schema.course} course
        ON course.id = link.course_id AND course.status = 'ACTIVE'
       AND course.type = 'COMPLIANCE' AND course.compliance IS NOT NULL
      JOIN ${schema.groupmember} gm
        ON gm.group_id = course.group_id AND gm.profile_id = member.profile_id AND gm.role_id = ${ROLE.STUDENT}
      WHERE source.rule_id = ${ruleId} AND source.revoked_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM ${schema.courseCompletionRecord} record
          WHERE record.course_id = course.id AND record.profile_id = member.profile_id
        )
    `);

    return rows.map((row) => row.profile_id);
  } catch (error) {
    console.error('listRuleMemberProfileIdsMissingCompliance error:', error);
    throw new Error(
      `Failed to list rule members missing compliance records: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Live members holding a rule's source, for revoking every one when the rule is removed. */
export async function listRuleMembers(
  ruleId: string,
  dbClient: DbOrTxClient = db
): Promise<Array<{ memberId: string; profileId: string }>> {
  try {
    const rows = await dbClient
      .select({ memberId: schema.learningPathMember.id, profileId: schema.learningPathMember.profileId })
      .from(schema.learningPathMemberSource)
      .innerJoin(
        schema.learningPathMember,
        eq(schema.learningPathMember.id, schema.learningPathMemberSource.learningPathMemberId)
      )
      .where(
        and(
          eq(schema.learningPathMemberSource.ruleId, ruleId),
          isNull(schema.learningPathMemberSource.revokedAt),
          isNull(schema.learningPathMember.removedAt)
        )
      )
      .orderBy(schema.learningPathMember.profileId);

    return rows;
  } catch (error) {
    console.error('listRuleMembers error:', error);
    throw new Error(`Failed to list rule members: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** How many live members would leave the path if this rule went: their only live source is it. */
export async function countMembersOnlyThroughRule(ruleId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient.execute<{ count: number }>(sql`
      SELECT COUNT(*)::int AS count
      FROM ${schema.learningPathMemberSource} source
      JOIN ${schema.learningPathMember} member ON member.id = source.learning_path_member_id
      WHERE source.rule_id = ${ruleId}
        AND source.revoked_at IS NULL
        AND member.removed_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM ${schema.learningPathMemberSource} other
          WHERE other.learning_path_member_id = member.id
            AND other.revoked_at IS NULL
            AND other.id <> source.id
        )
    `);

    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('countMembersOnlyThroughRule error:', error);
    throw new Error(`Failed to count rule-only members: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Records a way a member got in; a live source of the same kind (or rule) is kept as is. */
export async function addMemberSource(
  input: { memberId: string; source: TLearningPathMemberSourceKind; ruleId?: string | null },
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    if (input.source === 'RULE') {
      const ruleLive = input.ruleId ? await lockLiveEnrollmentRuleForShare(input.ruleId, dbClient) : false;

      if (!ruleLive) return false;
    }

    await dbClient
      .insert(schema.learningPathMemberSource)
      .values({
        learningPathMemberId: input.memberId,
        source: input.source,
        ruleId: input.source === 'RULE' ? (input.ruleId ?? null) : null
      })
      .onConflictDoNothing();

    return true;
  } catch (error) {
    console.error('addMemberSource error:', error);
    throw new Error(`Failed to add member source: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Revokes one rule's live source for a member. */
export async function revokeRuleMemberSource(
  memberId: string,
  ruleId: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.learningPathMemberSource)
      .set({ revokedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.learningPathMemberSource.learningPathMemberId, memberId),
          eq(schema.learningPathMemberSource.ruleId, ruleId),
          isNull(schema.learningPathMemberSource.revokedAt)
        )
      );
  } catch (error) {
    console.error('revokeRuleMemberSource error:', error);
    throw new Error(`Failed to revoke member source: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Revokes the live non-rule sources (direct, invite link, self-enrolment) of a member. */
export async function revokeIndividualMemberSources(memberId: string, dbClient: DbOrTxClient = db): Promise<void> {
  try {
    await dbClient
      .update(schema.learningPathMemberSource)
      .set({ revokedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.learningPathMemberSource.learningPathMemberId, memberId),
          sql`${schema.learningPathMemberSource.source} <> 'RULE'`,
          isNull(schema.learningPathMemberSource.revokedAt)
        )
      );
  } catch (error) {
    console.error('revokeIndividualMemberSources error:', error);
    throw new Error(`Failed to revoke member sources: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Number of live sources a member still has. */
export async function countLiveMemberSources(memberId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(schema.learningPathMemberSource)
      .where(
        and(
          eq(schema.learningPathMemberSource.learningPathMemberId, memberId),
          isNull(schema.learningPathMemberSource.revokedAt)
        )
      );

    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('countLiveMemberSources error:', error);
    throw new Error(`Failed to count member sources: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface TMemberSourceLabel {
  source: TLearningPathMemberSourceKind;
  ruleId: string | null;
  ruleKind: TLearningPathEnrollmentRuleKind | null;
  cohortId: string | null;
  cohortName: string | null;
}

/** Live sources per member, for showing how each person was enrolled. */
export async function listLiveMemberSources(
  memberIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, TMemberSourceLabel[]>> {
  const byMember = new Map<string, TMemberSourceLabel[]>(memberIds.map((memberId) => [memberId, []]));
  if (memberIds.length === 0) return byMember;

  try {
    const rows = await dbClient
      .select({
        memberId: schema.learningPathMemberSource.learningPathMemberId,
        source: schema.learningPathMemberSource.source,
        ruleId: schema.learningPathMemberSource.ruleId,
        ruleKind: schema.learningPathEnrollmentRule.kind,
        cohortId: schema.learningPathEnrollmentRule.cohortId,
        cohortName: schema.cohort.name
      })
      .from(schema.learningPathMemberSource)
      .leftJoin(
        schema.learningPathEnrollmentRule,
        eq(schema.learningPathEnrollmentRule.id, schema.learningPathMemberSource.ruleId)
      )
      .leftJoin(schema.cohort, eq(schema.cohort.id, schema.learningPathEnrollmentRule.cohortId))
      .where(
        and(
          inArray(schema.learningPathMemberSource.learningPathMemberId, memberIds),
          isNull(schema.learningPathMemberSource.revokedAt)
        )
      )
      .orderBy(schema.learningPathMemberSource.grantedAt);

    for (const { memberId, ...label } of rows) {
      byMember.get(memberId)?.push(label);
    }

    return byMember;
  } catch (error) {
    console.error('listLiveMemberSources error:', error);
    throw new Error(`Failed to list member sources: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
