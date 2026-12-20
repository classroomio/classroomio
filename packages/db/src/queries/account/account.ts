import * as schema from '@db/schema';

import type { TNewOrganization, TOrganization } from '@db/types';
import { and, count, eq, inArray, max, ne, or, type SQLWrapper } from 'drizzle-orm';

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

/** The account an organization belongs to: its own id when it is the primary, its parent's id otherwise. */
export async function getOrganizationFamilyRootId(orgId: string, dbClient: DbOrTxClient = db): Promise<string> {
  const [row] = await dbClient
    .select({ parentOrganizationId: schema.organization.parentOrganizationId })
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .limit(1);

  return row?.parentOrganizationId ?? orgId;
}

export async function listOrganizationsForAccount(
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
    console.error('listOrganizationsForAccount error:', error);
    throw new Error(
      `Failed to list account organizations: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function countOrganizationsForAccount(primaryOrgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: count() })
      .from(schema.organization)
      .where(or(eq(schema.organization.id, primaryOrgId), eq(schema.organization.parentOrganizationId, primaryOrgId)));

    return row?.count ?? 0;
  } catch (error) {
    console.error('countOrganizationsForAccount error:', error);
    throw new Error(
      `Failed to count account organizations: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function listAccountOrgIds(primaryOrgId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  const rows = await listOrganizationsForAccount(primaryOrgId, dbClient);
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

export type CreateSecondaryOrganizationInput = {
  parentOrganizationId: string;
  name: string;
  siteName: string;
  ownerProfileId: string;
  ownerRoleId: number;
};

async function insertSecondaryOrganization(
  input: CreateSecondaryOrganizationInput,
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
 * Creates a secondary organization and its owner membership. Runs in `dbClient` when given, otherwise in its own
 * transaction.
 */
export async function createSecondaryOrganization(
  input: CreateSecondaryOrganizationInput,
  dbClient?: DbOrTxClient
): Promise<TOrganization> {
  try {
    if (dbClient) {
      return await insertSecondaryOrganization(input, dbClient);
    }

    return await db.transaction((tx) => insertSecondaryOrganization(input, tx));
  } catch (error) {
    console.error('createSecondaryOrganization error:', error);
    throw new Error(
      `Failed to create secondary organization: ${error instanceof Error ? error.message : 'Unknown error'}`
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

async function removeSecondaryOrganizationRows(orgId: string, tx: DbOrTxClient): Promise<void> {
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
export async function deleteSecondaryOrganization(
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

      await removeSecondaryOrganizationRows(orgId, tx);

      return { deleted: true };
    });
  } catch (error) {
    console.error('deleteSecondaryOrganization error:', error);
    throw new Error(`Failed to delete organization: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export type OrganizationActivity = {
  organizationId: string;
  courseCount: number;
  lastActiveAt: string | null;
};

/** Live course count and most recent learner lesson activity for each of the given organizations. */
export async function listOrganizationActivity(
  orgIds: string[],
  dbClient: DbOrTxClient = db
): Promise<OrganizationActivity[]> {
  if (orgIds.length === 0) return [];

  try {
    const [courseRows, activityRows] = await Promise.all([
      dbClient
        .select({ organizationId: schema.group.organizationId, courseCount: count(schema.course.id) })
        .from(schema.course)
        .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
        .where(and(inArray(schema.group.organizationId, orgIds), ne(schema.course.status, 'DELETED')))
        .groupBy(schema.group.organizationId),
      dbClient
        .select({ organizationId: schema.group.organizationId, lastActiveAt: max(schema.lessonCompletion.updatedAt) })
        .from(schema.lessonCompletion)
        .innerJoin(schema.lesson, eq(schema.lessonCompletion.lessonId, schema.lesson.id))
        .innerJoin(schema.course, eq(schema.lesson.courseId, schema.course.id))
        .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
        .where(inArray(schema.group.organizationId, orgIds))
        .groupBy(schema.group.organizationId)
    ]);

    const courseCountByOrg = new Map(courseRows.map((row) => [row.organizationId, Number(row.courseCount)]));
    const lastActiveByOrg = new Map(activityRows.map((row) => [row.organizationId, row.lastActiveAt]));

    return orgIds.map((organizationId) => ({
      organizationId,
      courseCount: courseCountByOrg.get(organizationId) ?? 0,
      lastActiveAt: lastActiveByOrg.get(organizationId) ?? null
    }));
  } catch (error) {
    console.error('listOrganizationActivity error:', error);
    throw new Error(
      `Failed to load organization activity: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}
