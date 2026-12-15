import * as schema from '@db/schema';

import type { TNewOrganization, TOrganization } from '@db/types';
import { and, count, eq, inArray, isNull, ne, or, type SQLWrapper } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

export async function getAccountPrimary(orgId: string, dbClient: DbOrTxClient = db): Promise<TOrganization | null> {
  try {
    const [row] = await dbClient.select().from(schema.organization).where(eq(schema.organization.id, orgId)).limit(1);

    if (!row) return null;

    if (!row.parentOrganizationId) {
      return row as TOrganization;
    }

    const [parent] = await dbClient
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.id, row.parentOrganizationId))
      .limit(1);

    return (parent ?? null) as TOrganization | null;
  } catch (error) {
    console.error('getAccountPrimary error:', error);
    throw new Error(`Failed to resolve account primary: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function listWorkspacesForAccount(
  primaryOrgId: string,
  dbClient: DbOrTxClient = db
): Promise<TOrganization[]> {
  try {
    const rows = await dbClient
      .select()
      .from(schema.organization)
      .where(or(eq(schema.organization.id, primaryOrgId), eq(schema.organization.parentOrganizationId, primaryOrgId)));

    return rows as TOrganization[];
  } catch (error) {
    console.error('listWorkspacesForAccount error:', error);
    throw new Error(`Failed to list account workspaces: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function countWorkspacesForAccount(primaryOrgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: count() })
      .from(schema.organization)
      .where(or(eq(schema.organization.id, primaryOrgId), eq(schema.organization.parentOrganizationId, primaryOrgId)));

    return row?.count ?? 0;
  } catch (error) {
    console.error('countWorkspacesForAccount error:', error);
    throw new Error(`Failed to count account workspaces: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function listAccountOrgIds(primaryOrgId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  const rows = await listWorkspacesForAccount(primaryOrgId, dbClient);
  return rows.map((row) => row.id);
}

export async function getActivePlanForPrimary(
  primaryOrgId: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  try {
    const [row] = await dbClient
      .select({ planName: schema.organizationPlan.planName })
      .from(schema.organizationPlan)
      .where(and(eq(schema.organizationPlan.orgId, primaryOrgId), eq(schema.organizationPlan.isActive, true)))
      .limit(1);

    return row?.planName ?? null;
  } catch (error) {
    console.error('getActivePlanForPrimary error:', error);
    throw new Error(`Failed to fetch active plan: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export type CreateSecondaryWorkspaceInput = {
  parentOrganizationId: string;
  name: string;
  siteName: string;
  ownerProfileId: string;
  ownerRoleId: number;
};

async function insertSecondaryWorkspace(
  input: CreateSecondaryWorkspaceInput,
  tx: DbOrTxClient
): Promise<TOrganization> {
  const insertValues: TNewOrganization = {
    name: input.name,
    siteName: input.siteName,
    parentOrganizationId: input.parentOrganizationId
  } as TNewOrganization;

  const [created] = await tx.insert(schema.organization).values(insertValues).returning();

  if (!created) {
    throw new Error('Insert returned no rows');
  }

  await tx.insert(schema.organizationmember).values({
    organizationId: created.id,
    profileId: input.ownerProfileId,
    roleId: input.ownerRoleId,
    verified: true
  });

  return created as TOrganization;
}

/**
 * Creates a secondary workspace and its owner membership. Runs in `dbClient` when given, otherwise in its own
 * transaction.
 */
export async function createSecondaryWorkspace(
  input: CreateSecondaryWorkspaceInput,
  dbClient?: DbOrTxClient
): Promise<TOrganization> {
  try {
    if (dbClient) {
      return await insertSecondaryWorkspace(input, dbClient);
    }

    return await db.transaction((tx) => insertSecondaryWorkspace(input, tx));
  } catch (error) {
    console.error('createSecondaryWorkspace error:', error);
    throw new Error(
      `Failed to create secondary workspace: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

async function purgeDeletedCourses(orgGroupIds: SQLWrapper, tx: DbOrTxClient): Promise<void> {
  const courseIds = tx
    .select({ id: schema.course.id })
    .from(schema.course)
    .where(inArray(schema.course.groupId, orgGroupIds));
  const courseQuestionIds = tx
    .select({ id: schema.communityQuestion.id })
    .from(schema.communityQuestion)
    .where(inArray(schema.communityQuestion.courseId, courseIds));
  const courseNewsfeedIds = tx
    .select({ id: schema.courseNewsfeed.id })
    .from(schema.courseNewsfeed)
    .where(inArray(schema.courseNewsfeed.courseId, courseIds));

  await tx.delete(schema.communityAnswer).where(inArray(schema.communityAnswer.questionId, courseQuestionIds));
  await tx.delete(schema.communityQuestion).where(inArray(schema.communityQuestion.courseId, courseIds));
  await tx
    .delete(schema.courseNewsfeedComment)
    .where(inArray(schema.courseNewsfeedComment.courseNewsfeedId, courseNewsfeedIds));
  await tx.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, courseIds));
  await tx.delete(schema.groupAttendance).where(inArray(schema.groupAttendance.courseId, courseIds));
  await tx.delete(schema.aiChatModelContext).where(inArray(schema.aiChatModelContext.courseId, courseIds));
  await tx.delete(schema.aiChatConversation).where(inArray(schema.aiChatConversation.courseId, courseIds));
  await tx.delete(schema.courseActivity).where(inArray(schema.courseActivity.courseId, courseIds));
  await tx.delete(schema.exercise).where(inArray(schema.exercise.courseId, courseIds));
  await tx.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
  await tx.delete(schema.course).where(inArray(schema.course.groupId, orgGroupIds));
}

async function removeSecondaryWorkspaceRows(orgId: string, tx: DbOrTxClient): Promise<void> {
  const orgGroupIds = tx
    .select({ id: schema.group.id })
    .from(schema.group)
    .where(eq(schema.group.organizationId, orgId));
  const orgMemberIds = tx
    .select({ id: schema.organizationmember.id })
    .from(schema.organizationmember)
    .where(eq(schema.organizationmember.organizationId, orgId));
  const orgQuestionIds = tx
    .select({ id: schema.communityQuestion.id })
    .from(schema.communityQuestion)
    .where(
      or(eq(schema.communityQuestion.organizationId, orgId), inArray(schema.communityQuestion.authorId, orgMemberIds))
    );
  const orgQuizIds = tx.select({ id: schema.quiz.id }).from(schema.quiz).where(eq(schema.quiz.organizationId, orgId));

  await tx
    .delete(schema.communityAnswer)
    .where(
      or(
        inArray(schema.communityAnswer.questionId, orgQuestionIds),
        inArray(schema.communityAnswer.authorId, orgMemberIds)
      )
    );
  await tx
    .delete(schema.communityQuestion)
    .where(
      or(eq(schema.communityQuestion.organizationId, orgId), inArray(schema.communityQuestion.authorId, orgMemberIds))
    );
  await purgeDeletedCourses(orgGroupIds, tx);
  await tx.delete(schema.quizPlay).where(inArray(schema.quizPlay.quizId, orgQuizIds));
  await tx.delete(schema.quiz).where(eq(schema.quiz.organizationId, orgId));
  await tx.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, orgGroupIds));
  await tx.delete(schema.group).where(eq(schema.group.organizationId, orgId));
  await tx
    .update(schema.organizationPlan)
    .set({ triggeredBy: null })
    .where(inArray(schema.organizationPlan.triggeredBy, orgMemberIds));
  await tx.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
  await tx.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
  await tx.delete(schema.organizationContacts).where(eq(schema.organizationContacts.organizationId, orgId));
  await tx.delete(schema.organizationEmaillist).where(eq(schema.organizationEmaillist.organizationId, orgId));
  await tx
    .delete(schema.organizationAutomationUsage)
    .where(eq(schema.organizationAutomationUsage.organizationId, orgId));
  await tx.delete(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, orgId));
  await tx.delete(schema.aiCreditPurchase).where(eq(schema.aiCreditPurchase.orgId, orgId));
  await tx.delete(schema.aiCreditBalance).where(eq(schema.aiCreditBalance.orgId, orgId));
  await tx
    .update(schema.earlyAdopterClaim)
    .set({ claimedOrgId: null })
    .where(eq(schema.earlyAdopterClaim.claimedOrgId, orgId));
  await tx.delete(schema.organization).where(eq(schema.organization.id, orgId));
}

/**
 * Deletes a child organization with every row that references it, in one transaction, including the courses its
 * admins already deleted. Refuses the primary organization and any organization that still has a course that is not
 * deleted.
 */
export async function deleteSecondaryWorkspace(
  orgId: string
): Promise<{ deleted: boolean; reason?: 'NOT_FOUND' | 'IS_PRIMARY' | 'HAS_COURSES' }> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          id: schema.organization.id,
          parentOrganizationId: schema.organization.parentOrganizationId
        })
        .from(schema.organization)
        .where(eq(schema.organization.id, orgId))
        .limit(1)
        .for('update');

      if (!row) {
        return { deleted: false, reason: 'NOT_FOUND' as const };
      }

      if (!row.parentOrganizationId) {
        return { deleted: false, reason: 'IS_PRIMARY' as const };
      }

      const [courseRow] = await tx
        .select({ id: schema.course.id })
        .from(schema.course)
        .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
        .where(and(eq(schema.group.organizationId, orgId), ne(schema.course.status, 'DELETED')))
        .limit(1);

      if (courseRow) {
        return { deleted: false, reason: 'HAS_COURSES' as const };
      }

      await removeSecondaryWorkspaceRows(orgId, tx);

      return { deleted: true };
    });
  } catch (error) {
    console.error('deleteSecondaryWorkspace error:', error);
    throw new Error(`Failed to delete workspace: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function setSecondariesReadOnlyUntil(primaryOrgId: string, until: Date): Promise<number> {
  try {
    const result = await db
      .update(schema.organization)
      .set({ readOnlyUntil: until.toISOString() })
      .where(eq(schema.organization.parentOrganizationId, primaryOrgId))
      .returning({ id: schema.organization.id });

    return result.length;
  } catch (error) {
    console.error('setSecondariesReadOnlyUntil error:', error);
    throw new Error(`Failed to set secondaries read-only: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function clearSecondariesReadOnly(primaryOrgId: string): Promise<number> {
  try {
    const result = await db
      .update(schema.organization)
      .set({ readOnlyUntil: null })
      .where(eq(schema.organization.parentOrganizationId, primaryOrgId))
      .returning({ id: schema.organization.id });

    return result.length;
  } catch (error) {
    console.error('clearSecondariesReadOnly error:', error);
    throw new Error(
      `Failed to clear secondaries read-only: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function findAccountsOverAllowance(
  allowanceByPlan: Record<string, number>
): Promise<Array<{ primaryOrgId: string; planName: string | null; workspaceCount: number }>> {
  try {
    const primaries = await db
      .select({
        id: schema.organization.id,
        planName: schema.organizationPlan.planName
      })
      .from(schema.organization)
      .leftJoin(
        schema.organizationPlan,
        and(eq(schema.organization.id, schema.organizationPlan.orgId), eq(schema.organizationPlan.isActive, true))
      )
      .where(isNull(schema.organization.parentOrganizationId));

    if (primaries.length === 0) return [];

    const childCounts = await db
      .select({
        parentOrganizationId: schema.organization.parentOrganizationId,
        c: count()
      })
      .from(schema.organization)
      .where(
        inArray(
          schema.organization.parentOrganizationId,
          primaries.map((p) => p.id)
        )
      )
      .groupBy(schema.organization.parentOrganizationId);

    const childCountByParent = new Map<string, number>();
    for (const row of childCounts) {
      if (row.parentOrganizationId) childCountByParent.set(row.parentOrganizationId, row.c);
    }

    const offenders: Array<{ primaryOrgId: string; planName: string | null; workspaceCount: number }> = [];
    for (const primary of primaries) {
      const total = 1 + (childCountByParent.get(primary.id) ?? 0);
      const allowance = allowanceByPlan[primary.planName ?? ''] ?? 1;
      if (total > allowance) {
        offenders.push({ primaryOrgId: primary.id, planName: primary.planName, workspaceCount: total });
      }
    }

    return offenders;
  } catch (error) {
    console.error('findAccountsOverAllowance error:', error);
    throw new Error(
      `Failed to find accounts over allowance: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}
