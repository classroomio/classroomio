import * as schema from '@db/schema';

import { inviteHoldsSeatSql } from './invite-status';
import {
  lockLearningPathMemberSources,
  lockOrgLearningPathMembers
} from '@db/queries/learning-path/learning-path-member';
import type { OrganizationPlan, OrganizationWithMemberAndPlans, OrganizationWithPlans } from './types';
import type {
  TNewOrganization,
  TNewOrganizationPlan,
  TNewOrganizationmember,
  TOrganization,
  TOrganizationPlan,
  TOrganizationmember
} from '@db/types';
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  notExists,
  notInArray,
  or,
  sql
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { PLAN, type BillingInterval } from '@cio/utils/plans';
import { ROLE } from '@cio/utils/constants';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { OrganizationMemberStatus } from './member-lifecycle';
import type { TAudienceSortBy, TAudienceSortOrder } from '@cio/utils/validation/organization';

const planBillingIntervalSql =
  sql<BillingInterval | null>`CASE COALESCE(organization_plan.payload->>'recurringInterval', organization_plan.payload->>'recurring_interval') WHEN 'year' THEN 'yearly' WHEN 'month' THEN 'monthly' END`.as(
    'billingInterval'
  );

export function getOrgIdBySiteName(siteName: string) {
  return db.select().from(schema.organization).where(eq(schema.organization.siteName, siteName)).limit(1);
}

/**
 * Hostnames (lowercase) for organizations with a verified custom domain.
 * Used by the API to warm an in-memory CORS / trusted-origin registry at startup.
 */
export async function getVerifiedCustomDomainHostnames(): Promise<string[]> {
  try {
    const rows = await db
      .select({ customDomain: schema.organization.customDomain })
      .from(schema.organization)
      .where(and(eq(schema.organization.isCustomDomainVerified, true), isNotNull(schema.organization.customDomain)));

    return [...new Set(rows.map((row) => row.customDomain?.trim().toLowerCase()).filter(Boolean) as string[])];
  } catch (error) {
    console.error('getVerifiedCustomDomainHostnames error:', error);
    throw new Error(
      `Failed to load verified custom domains: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function isVerifiedCustomDomainHostname(hostname: string): Promise<boolean> {
  try {
    const normalizedHostname = hostname.trim().toLowerCase();
    const rows = await db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(
        and(
          eq(schema.organization.isCustomDomainVerified, true),
          sql`lower(${schema.organization.customDomain}) = ${normalizedHostname}`
        )
      )
      .limit(1);

    return rows.length > 0;
  } catch (error) {
    console.error('isVerifiedCustomDomainHostname error:', error);
    throw new Error(`Failed to check custom domain: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * The billing customer behind an org plan row: the plan subscription's customer, else the customer of the latest
 * add-on subscription on the same org, so an org on a plan granted by hand that bought an add-on can still open its
 * billing portal.
 */
function planCustomerIdSql() {
  return sql<string | null>`COALESCE(
    organization_plan.payload->>'customerId',
    organization_plan.payload->>'customer_id',
    (
      SELECT COALESCE(oa.payload->>'customerId', oa.payload->>'customer_id')
      FROM organization_addon oa
      WHERE oa.org_id = organization_plan.org_id
      ORDER BY oa.created_at DESC
      LIMIT 1
    )
  )`;
}

export const getOrganizationByProfileId = async (
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<OrganizationWithMemberAndPlans[]> => {
  const result = await dbClient
    .select({
      organization: schema.organization,
      memberId: schema.organizationmember.id,
      roleId: schema.organizationmember.roleId,
      plan: {
        planName: schema.organizationPlan.planName,
        isActive: schema.organizationPlan.isActive,
        provider: schema.organizationPlan.provider,
        subscriptionId: schema.organizationPlan.subscriptionId,
        customerId: planCustomerIdSql().as('customerId'),
        billingInterval: planBillingIntervalSql
      }
    })
    .from(schema.organization)
    .leftJoin(schema.organizationmember, eq(schema.organization.id, schema.organizationmember.organizationId))
    .leftJoin(schema.organizationPlan, eq(schema.organization.id, schema.organizationPlan.orgId))
    .where(and(eq(schema.organizationmember.profileId, profileId), eq(schema.organizationmember.status, 'ACTIVE')));

  // Group by organization and collect plans into an array
  const organizationMap = new Map<
    string,
    {
      organization: typeof schema.organization.$inferSelect;
      memberId: number | undefined;
      roleId: number | undefined;
      plans: Array<OrganizationPlan>;
    }
  >();

  for (const row of result) {
    const orgId = row.organization.id;

    if (!organizationMap.has(orgId)) {
      organizationMap.set(orgId, {
        organization: row.organization,
        memberId: row.memberId ?? undefined,
        roleId: row.roleId ?? undefined,
        plans: []
      });
    }

    const orgData = organizationMap.get(orgId)!;

    // Add plan to array if it exists (not null)
    if (
      row.plan &&
      (row.plan.planName !== null ||
        row.plan.isActive !== null ||
        row.plan.provider !== null ||
        row.plan.subscriptionId !== null)
    ) {
      orgData.plans.push({
        planName: row.plan.planName,
        isActive: row.plan.isActive,
        provider: row.plan.provider,
        subscriptionId: row.plan.subscriptionId,
        customerId: row.plan.customerId as string | null,
        billingInterval: row.plan.billingInterval
      });
    }
  }

  return Array.from(organizationMap.values()).map(({ organization, ...rest }) => ({
    ...(organization as TOrganization),
    ...rest
  }));
};

export async function lockOrganizationForUpdate(orgId: string, dbClient: DbOrTxClient = db) {
  try {
    await dbClient
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.id, orgId))
      .for('update');
  } catch (error) {
    console.error('lockOrganizationForUpdate error:', error);
    throw new Error(`Failed to lock organization: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export const createOrganization = async (data: TNewOrganization, dbClient: DbOrTxClient = db) => {
  const [organization] = await dbClient.insert(schema.organization).values(data).returning();

  return organization;
};

export const createOrganizationMember = async (data: TNewOrganizationmember, dbClient: DbOrTxClient = db) => {
  if (!data.profileId && !data.email) {
    throw new Error('Cannot create organization member without a profileId or email');
  }

  const [member] = await dbClient.insert(schema.organizationmember).values(data).returning();

  return member;
};

export async function getOrganizationMemberByIdAndOrg(
  memberId: number,
  organizationId: string,
  dbClient: DbOrTxClient = db
): Promise<{ id: number; profileId: string | null } | null> {
  try {
    const [row] = await dbClient
      .select({
        id: schema.organizationmember.id,
        profileId: schema.organizationmember.profileId
      })
      .from(schema.organizationmember)
      .where(
        and(eq(schema.organizationmember.id, memberId), eq(schema.organizationmember.organizationId, organizationId))
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getOrganizationMemberByIdAndOrg error:', error);
    throw new Error(
      `Failed to resolve organization membership: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getOrganizationMemberIdByOrgAndProfile(
  organizationId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<number | null> {
  try {
    const [row] = await dbClient
      .select({ id: schema.organizationmember.id })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.profileId, profileId)
        )
      )
      .limit(1);

    return row?.id ?? null;
  } catch (error) {
    console.error('getOrganizationMemberIdByOrgAndProfile error:', error);
    throw new Error(
      `Failed to resolve organization membership: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function listActiveOrganizationRoles(
  organizationId: string,
  profileIds: string[],
  dbClient: DbOrTxClient = db
) {
  if (profileIds.length === 0) return [];

  try {
    const rows = await dbClient
      .select({
        profileId: schema.organizationmember.profileId,
        roleId: schema.organizationmember.roleId
      })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          inArray(schema.organizationmember.profileId, profileIds),
          eq(schema.organizationmember.status, 'ACTIVE')
        )
      );

    return rows.flatMap((row) => (row.profileId ? [{ profileId: row.profileId, roleId: row.roleId }] : []));
  } catch (error) {
    console.error('listActiveOrganizationRoles error:', error);
    throw new Error(
      `Failed to list active organization roles: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Like `getOrganizationMemberIdByOrgAndProfile`, but only matches an ACTIVE
 * membership. For access checks (e.g. the course redirect) where deactivated
 * or archived learners must be treated as outsiders. Enrollment flows keep
 * using the status-agnostic lookup so they never insert a duplicate org row.
 */
export async function getActiveOrganizationMemberIdByOrgAndProfile(
  organizationId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<number | null> {
  try {
    const [row] = await dbClient
      .select({ id: schema.organizationmember.id })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.profileId, profileId),
          eq(schema.organizationmember.status, 'ACTIVE')
        )
      )
      .limit(1);

    return row?.id ?? null;
  } catch (error) {
    console.error('getActiveOrganizationMemberIdByOrgAndProfile error:', error);
    throw new Error(
      `Failed to resolve organization membership: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Creates multiple organization members in a single query
 * @param data Array of organization member creation data
 * @param dbClient Optional transaction client so callers can compose the insert atomically
 * @returns Array of created members
 */
export const createOrganizationMembers = async (data: TNewOrganizationmember[], dbClient: DbOrTxClient = db) => {
  if (data.length === 0) return [];
  for (const member of data) {
    if (!member.profileId && !member.email) {
      throw new Error('Cannot create organization member without a profileId or email');
    }
  }

  const members = await dbClient.insert(schema.organizationmember).values(data).onConflictDoNothing().returning();

  return members;
};

/**
 * Inserts the members that do not exist yet and returns only the rows it created.
 */
export async function insertOrganizationMembersOnConflictDoNothing(
  data: TNewOrganizationmember[],
  dbClient: DbOrTxClient = db
): Promise<TOrganizationmember[]> {
  if (data.length === 0) {
    return [];
  }
  for (const member of data) {
    if (!member.profileId && !member.email) {
      throw new Error('Cannot create organization member without a profileId or email');
    }
  }

  try {
    return await dbClient.insert(schema.organizationmember).values(data).onConflictDoNothing().returning();
  } catch (error) {
    console.error('insertOrganizationMembersOnConflictDoNothing error:', error);
    throw new Error(
      `Failed to insert organization members: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export const checkSiteNameExists = async (siteName: string, excludeOrgId?: string): Promise<boolean> => {
  const conditions = [eq(schema.organization.siteName, siteName)];

  if (excludeOrgId) {
    conditions.push(ne(schema.organization.id, excludeOrgId));
  }

  const result = await db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(and(...conditions))
    .limit(1);

  return result.length > 0;
};

/**
 * Gets an organization by siteName
 * @param siteName Organization site name
 * @returns Organization or null if not found
 */
export const getOrganizationBySiteName = async (siteName: string): Promise<TOrganization | null> => {
  const [organization] = await db
    .select()
    .from(schema.organization)
    .where(eq(schema.organization.siteName, siteName))
    .limit(1);

  return organization || null;
};

/**
 * Gets an organization by its verified custom domain.
 * Only matches rows where isCustomDomainVerified is true so we never auto-enroll
 * a signup into an org just because someone pointed DNS at us.
 */
export const getOrganizationByCustomDomain = async (customDomain: string): Promise<TOrganization | null> => {
  const [organization] = await db
    .select()
    .from(schema.organization)
    .where(
      and(
        eq(schema.organization.customDomain, customDomain.toLowerCase()),
        eq(schema.organization.isCustomDomainVerified, true)
      )
    )
    .limit(1);

  return organization || null;
};

/**
 * Gets an organization by ID
 * @param id Organization ID
 * @returns Organization or null if not found
 */
export const getOrganizationById = async (id: string, dbClient: DbOrTxClient = db): Promise<TOrganization | null> => {
  const [organization] = await dbClient
    .select()
    .from(schema.organization)
    .where(eq(schema.organization.id, id))
    .limit(1);

  return organization || null;
};

export const deleteOrganizationById = async (id: string) => {
  await db.delete(schema.organization).where(eq(schema.organization.id, id));
};

/**
 * Checks if an email already exists as a team member in an organization
 * @param orgId Organization ID
 * @param email Email address to check
 * @returns True if email exists, false otherwise
 */
export const checkEmailExistsInOrg = async (orgId: string, email: string): Promise<boolean> => {
  const normalizedEmail = email.toLowerCase();
  const result = await db
    .select({ id: schema.organizationmember.id })
    .from(schema.organizationmember)
    .where(
      and(
        eq(schema.organizationmember.organizationId, orgId),
        sql`lower(${schema.organizationmember.email}) = ${normalizedEmail}`
      )
    )
    .limit(1);

  return result.length > 0;
};

/**
 * Checks if an org has a member matching the given profileId or email.
 * Used to avoid creating duplicate members (e.g. when user has a pending invite).
 */
export const hasOrgMemberByProfileIdOrEmail = async (
  orgId: string,
  profileId: string,
  email: string | null | undefined
): Promise<boolean> => {
  const conditions = [eq(schema.organizationmember.organizationId, orgId)];

  const profileOrEmailMatch = or(
    eq(schema.organizationmember.profileId, profileId),
    ...(email ? [eq(schema.organizationmember.email, email.toLowerCase().trim())] : [])
  );

  const result = await db
    .select({ id: schema.organizationmember.id })
    .from(schema.organizationmember)
    .where(and(...conditions, profileOrEmailMatch))
    .limit(1);

  return result.length > 0;
};

/**
 * Adds the person as a student of the single self-hosted organization, only while the organization table contains
 * exactly one row; the table lock makes the singleton check and insert atomic with concurrent organization inserts.
 * Runs on `dbClient` when given (so the caller can bind in the same transaction), otherwise in its own transaction.
 * @returns `ensured` false when there is no single organization; `createdMember` set only when this call created the
 * membership; `organizationId` of the single organization, also when the person already had a pending row there
 */
export async function ensureSelfHostedStudentMembership(
  {
    profileId,
    email
  }: {
    profileId: string;
    email: string | null | undefined;
  },
  dbClient?: DbOrTxClient
): Promise<{ ensured: boolean; createdMember: TOrganizationmember | null; organizationId: string | null }> {
  const ensure = async (tx: DbOrTxClient) => {
    await tx.execute(sql`LOCK TABLE "organization" IN SHARE ROW EXCLUSIVE MODE`);

    const organizations = await tx
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .orderBy(schema.organization.createdAt)
      .limit(2);

    if (organizations.length !== 1) {
      return { ensured: false, createdMember: null, organizationId: null };
    }

    const organizationId = organizations[0].id;
    const normalizedEmail = email?.toLowerCase().trim();
    const profileOrEmailMatch = or(
      eq(schema.organizationmember.profileId, profileId),
      ...(normalizedEmail ? [eq(sql`lower(${schema.organizationmember.email})`, normalizedEmail)] : [])
    );
    const [existingMember] = await tx
      .select({ id: schema.organizationmember.id })
      .from(schema.organizationmember)
      .where(and(eq(schema.organizationmember.organizationId, organizationId), profileOrEmailMatch))
      .limit(1);

    if (existingMember) {
      return { ensured: true, createdMember: null, organizationId };
    }

    const memberData: TNewOrganizationmember = {
      organizationId,
      profileId,
      roleId: ROLE.STUDENT,
      verified: true
    };
    const createdMember = await createOrganizationMember(memberData, tx);

    return { ensured: true, createdMember, organizationId };
  };

  try {
    if (dbClient) return await ensure(dbClient);

    return await db.transaction(ensure);
  } catch (error) {
    console.error('ensureSelfHostedStudentMembership error:', error);
    throw new Error('Failed to ensure self-hosted student membership');
  }
}

/**
 * Checks which emails already exist as team members in an organization (bulk check)
 * Checks both organizationmember.email and profile.email (via organizationmember.profileId)
 * @param orgId Organization ID
 * @param emails Array of email addresses to check (should already be normalized)
 * @returns Array of emails that already exist in the organization
 */
export const checkEmailsExistInOrg = async (orgId: string, emails: string[]): Promise<string[]> => {
  if (emails.length === 0) {
    return [];
  }

  const [orgMemberEmails, profileEmails] = await Promise.all([
    db
      .select({ email: schema.organizationmember.email })
      .from(schema.organizationmember)
      .where(
        and(eq(schema.organizationmember.organizationId, orgId), inArray(schema.organizationmember.email, emails))
      ),
    db
      .select({ email: schema.profile.email })
      .from(schema.organizationmember)
      .innerJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
      .where(and(eq(schema.organizationmember.organizationId, orgId), inArray(schema.profile.email, emails)))
  ]);

  const existingEmails = new Set<string>();
  orgMemberEmails.forEach((r) => {
    if (r.email) {
      existingEmails.add(r.email.toLowerCase());
    }
  });
  profileEmails.forEach((r) => {
    if (r.email) {
      existingEmails.add(r.email.toLowerCase());
    }
  });

  return Array.from(existingEmails);
};

/**
 * Deletes an organization member by ID
 * @param orgId Organization ID
 * @param memberId Member ID to delete
 * @returns Deleted member or null if not found
 */
export const deleteOrganizationMember = async (orgId: string, memberId: number, dbClient: DbOrTxClient = db) => {
  const [deleted] = await dbClient
    .delete(schema.organizationmember)
    .where(and(eq(schema.organizationmember.organizationId, orgId), eq(schema.organizationmember.id, memberId)))
    .returning();

  return deleted || null;
};

/**
 * Deletes a student membership and their enrolments in this org, in one
 * transaction. `groupmember` rows outlive the membership, so leaving them
 * would silently resurrect old enrolments if the person were re-added. The
 * same goes for cohort, program and path memberships: the grant cascade
 * removes course access, but the rows would keep them listed, counted and
 * enrolled. Grants need no extra revoke step — they go with the groupmember
 * rows in the same transaction.
 */
export const deleteOrganizationAudienceMember = async (orgId: string, memberId: number) => {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ profileId: schema.organizationmember.profileId })
        .from(schema.organizationmember)
        .where(
          and(
            eq(schema.organizationmember.organizationId, orgId),
            eq(schema.organizationmember.id, memberId),
            eq(schema.organizationmember.roleId, ROLE.STUDENT)
          )
        )
        .limit(1);

      if (existing?.profileId) {
        await lockLearningPathMembersForOrgProfiles(orgId, [existing.profileId], tx);
      }

      const [deleted] = await tx
        .delete(schema.organizationmember)
        .where(
          and(
            eq(schema.organizationmember.organizationId, orgId),
            eq(schema.organizationmember.id, memberId),
            eq(schema.organizationmember.roleId, ROLE.STUDENT)
          )
        )
        .returning();

      if (!deleted) {
        return null;
      }

      if (deleted.profileId) {
        await deleteGroupMembershipsForOrgProfiles(orgId, [deleted.profileId], tx);
        await deleteCohortMembershipsForOrgProfiles(orgId, [deleted.profileId], tx);
        await deleteProgramMembershipsForOrgProfiles(orgId, [deleted.profileId], tx);
        await softRemoveLearningPathMembershipsForOrgProfiles(orgId, [deleted.profileId], tx);
      }

      return deleted;
    });
  } catch (error) {
    console.error('deleteOrganizationAudienceMember error:', error);
    throw new Error('Failed to delete organization audience member');
  }
};

/** Scoped through `group.organization_id`, so other orgs are left alone. */
export const deleteGroupMembershipsForOrgProfiles = async (
  orgId: string,
  profileIds: string[],
  dbClient: DbOrTxClient = db
): Promise<number> => {
  if (profileIds.length === 0) {
    return 0;
  }

  try {
    const orgGroupIds = dbClient
      .select({ id: schema.group.id })
      .from(schema.group)
      .where(eq(schema.group.organizationId, orgId));

    const removed = await dbClient
      .delete(schema.groupmember)
      .where(and(inArray(schema.groupmember.profileId, profileIds), inArray(schema.groupmember.groupId, orgGroupIds)))
      .returning({ id: schema.groupmember.id });

    return removed.length;
  } catch (error) {
    console.error('deleteGroupMembershipsForOrgProfiles error:', error);
    throw new Error('Failed to delete group memberships for organization profiles');
  }
};

/** Scoped through `cohort.organization_id`, so other orgs are left alone. */
export const deleteCohortMembershipsForOrgProfiles = async (
  orgId: string,
  profileIds: string[],
  dbClient: DbOrTxClient = db
): Promise<number> => {
  if (profileIds.length === 0) {
    return 0;
  }

  try {
    const orgCohortIds = dbClient
      .select({ id: schema.cohort.id })
      .from(schema.cohort)
      .where(eq(schema.cohort.organizationId, orgId));

    const removed = await dbClient
      .delete(schema.cohortMember)
      .where(
        and(inArray(schema.cohortMember.profileId, profileIds), inArray(schema.cohortMember.cohortId, orgCohortIds))
      )
      .returning({ id: schema.cohortMember.id });

    return removed.length;
  } catch (error) {
    console.error('deleteCohortMembershipsForOrgProfiles error:', error);
    throw new Error('Failed to delete cohort memberships for organization profiles');
  }
};

/**
 * Hard-deletes program memberships for profiles in the org's programs.
 * Scoped through `program.organization_id`, so other orgs are left alone.
 */
export const deleteProgramMembershipsForOrgProfiles = async (
  orgId: string,
  profileIds: string[],
  dbClient: DbOrTxClient = db
): Promise<number> => {
  if (profileIds.length === 0) {
    return 0;
  }

  try {
    const orgProgramIds = dbClient
      .select({ id: schema.program.id })
      .from(schema.program)
      .where(eq(schema.program.organizationId, orgId));

    const removed = await dbClient
      .delete(schema.programMember)
      .where(
        and(inArray(schema.programMember.profileId, profileIds), inArray(schema.programMember.programId, orgProgramIds))
      )
      .returning({ id: schema.programMember.id });

    return removed.length;
  } catch (error) {
    console.error('deleteProgramMembershipsForOrgProfiles error:', error);
    throw new Error('Failed to delete program memberships for organization profiles');
  }
};

/**
 * Takes the per-member source lock (see `lockLearningPathMemberSources`) for the profiles' live
 * memberships in this org's paths, in `(learningPathId, profileId)` order, so audience deletion
 * serializes with enrollment-rule revocation instead of deadlocking against it. Needs a
 * transaction client; the lock is released at commit.
 */
export async function lockLearningPathMembersForOrgProfiles(
  orgId: string,
  profileIds: string[],
  dbClient: DbOrTxClient
): Promise<void> {
  if (profileIds.length === 0) return;

  await lockOrgLearningPathMembers(orgId, dbClient);

  const pairs = await dbClient
    .select({
      learningPathId: schema.learningPathMember.learningPathId,
      profileId: schema.learningPathMember.profileId
    })
    .from(schema.learningPathMember)
    .innerJoin(
      schema.learningPath,
      and(
        eq(schema.learningPath.id, schema.learningPathMember.learningPathId),
        eq(schema.learningPath.organizationId, orgId)
      )
    )
    .where(and(inArray(schema.learningPathMember.profileId, profileIds), isNull(schema.learningPathMember.removedAt)))
    .orderBy(schema.learningPathMember.learningPathId, schema.learningPathMember.profileId);

  for (const pair of pairs) {
    await lockLearningPathMemberSources(pair.learningPathId, pair.profileId, dbClient);
  }
}

/**
 * Soft-removes path memberships for profiles in the org's paths (sets
 * `removedAt`), keeping their progress and certificates. Scoped through
 * `learning_path.organization_id`, so other orgs are left alone.
 */
export const softRemoveLearningPathMembershipsForOrgProfiles = async (
  orgId: string,
  profileIds: string[],
  dbClient: DbOrTxClient = db
): Promise<number> => {
  if (profileIds.length === 0) {
    return 0;
  }

  try {
    await lockLearningPathMembersForOrgProfiles(orgId, profileIds, dbClient);

    const orgPathIds = dbClient
      .select({ id: schema.learningPath.id })
      .from(schema.learningPath)
      .where(eq(schema.learningPath.organizationId, orgId));

    const removed = await dbClient
      .update(schema.learningPathMember)
      .set({ removedAt: new Date().toISOString() })
      .where(
        and(
          inArray(schema.learningPathMember.profileId, profileIds),
          inArray(schema.learningPathMember.learningPathId, orgPathIds),
          isNull(schema.learningPathMember.removedAt)
        )
      )
      .returning({ id: schema.learningPathMember.id });

    if (removed.length > 0) {
      await dbClient
        .update(schema.learningPathMemberSource)
        .set({ revokedAt: new Date().toISOString() })
        .where(
          and(
            inArray(
              schema.learningPathMemberSource.learningPathMemberId,
              removed.map((member) => member.id)
            ),
            isNull(schema.learningPathMemberSource.revokedAt)
          )
        );
    }

    return removed.length;
  } catch (error) {
    console.error('softRemoveLearningPathMembershipsForOrgProfiles error:', error);
    throw new Error('Failed to remove learning path memberships for organization profiles');
  }
};

/**
 * Updates a STUDENT audience member's email/verified flag, scoped to the org.
 * Accepts a transaction client so callers can pair it with invite changes.
 */
export const updateOrganizationAudienceMember = async (
  orgId: string,
  memberId: number,
  data: Partial<Pick<TNewOrganizationmember, 'email' | 'verified'>>,
  dbClient: DbOrTxClient = db
) => {
  const [updated] = await dbClient
    .update(schema.organizationmember)
    .set(data)
    .where(
      and(
        eq(schema.organizationmember.organizationId, orgId),
        eq(schema.organizationmember.id, memberId),
        eq(schema.organizationmember.roleId, ROLE.STUDENT)
      )
    )
    .returning();

  return updated || null;
};

/**
 * Checks if a user is an admin of an organization
 * @param orgId Organization ID
 * @param profileId Profile ID to check
 * @returns True if user is admin, false otherwise
 */
export const isUserOrgAdmin = async (
  orgId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> => {
  const result = await dbClient
    .select({ roleId: schema.organizationmember.roleId })
    .from(schema.organizationmember)
    .where(
      and(
        eq(schema.organizationmember.organizationId, orgId),
        eq(schema.organizationmember.profileId, profileId),
        eq(schema.organizationmember.roleId, ROLE.ADMIN)
      )
    )
    .limit(1);

  return result.length > 0;
};

/**
 * Gets a user's role in an organization
 * @param orgId Organization ID
 * @param profileId Profile ID to check
 * @returns Role ID if user is a member, null otherwise
 */
export const getUserOrgRole = async (orgId: string, profileId: string): Promise<number | null> => {
  const result = await db
    .select({ roleId: schema.organizationmember.roleId })
    .from(schema.organizationmember)
    .where(
      and(
        eq(schema.organizationmember.organizationId, orgId),
        eq(schema.organizationmember.profileId, profileId),
        // Gates the LMS org route directly, so status must be checked here.
        eq(schema.organizationmember.status, 'ACTIVE')
      )
    )
    .limit(1);

  return result.length > 0 ? Number(result[0].roleId) : null;
};

/**
 * `ACTIVE` org memberships as { [orgId]: roleId }, attached to the Better Auth
 * session so middleware authorizes without a query. Excluding non-`ACTIVE`
 * here is what revokes org access everywhere at once.
 *
 * Cached on the session, so a status change lands on the next cache refresh —
 * immediate revocation must also invalidate the session.
 */
/**
 * One org's role for a profile, for API-key actor resolution. Null when the
 * profile holds no membership there, so key callers act with their creator's
 * real role (a demoted creator loses admin rights immediately).
 */
export const getOrganizationMemberRoleId = async (
  organizationId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<number | null> => {
  try {
    const [row] = await dbClient
      .select({ roleId: schema.organizationmember.roleId })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.profileId, profileId),
          eq(schema.organizationmember.status, 'ACTIVE')
        )
      )
      .limit(1);

    return row ? Number(row.roleId) : null;
  } catch (error) {
    console.error('getOrganizationMemberRoleId error:', error);
    throw new Error('Failed to fetch organization member role');
  }
};

/** Maps organizationId to roleId for a profile's ACTIVE memberships. Accepts a transaction client. */
export const getUserOrgRolesMap = async (
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<Record<string, number>> => {
  try {
    const rows = await dbClient
      .select({
        organizationId: schema.organizationmember.organizationId,
        roleId: schema.organizationmember.roleId
      })
      .from(schema.organizationmember)
      .where(and(eq(schema.organizationmember.profileId, profileId), eq(schema.organizationmember.status, 'ACTIVE')));

    const map: Record<string, number> = {};
    for (const row of rows) {
      map[row.organizationId] = Number(row.roleId);
    }

    return map;
  } catch (error) {
    console.error('getUserOrgRolesMap error:', error);
    throw new Error('Failed to fetch user org roles map');
  }
};

/**
 * Checks if a user is a team member (ADMIN or TUTOR) of an organization
 * @param orgId Organization ID
 * @param profileId Profile ID to check
 * @returns True if user is ADMIN or TUTOR, false otherwise
 */
export const isUserOrgTeamMember = async (orgId: string, profileId: string): Promise<boolean> => {
  const result = await db
    .select({ roleId: schema.organizationmember.roleId })
    .from(schema.organizationmember)
    .where(
      and(
        eq(schema.organizationmember.organizationId, orgId),
        eq(schema.organizationmember.profileId, profileId),
        or(eq(schema.organizationmember.roleId, ROLE.ADMIN), eq(schema.organizationmember.roleId, ROLE.TUTOR))
      )
    )
    .limit(1);

  return result.length > 0;
};

/**
 * Gets organization team members (non-students)
 * @param orgId Organization ID
 * @returns Array of team members with profile information
 */
export const getOrganizationTeam = async (orgId: string) => {
  const result = await db
    .select({
      id: schema.organizationmember.id,
      email: schema.organizationmember.email,
      verified: schema.organizationmember.verified,
      roleId: schema.organizationmember.roleId,
      lastActiveAt: schema.organizationmember.lastActiveAt,
      invitedAt: schema.organizationmember.createdAt,
      profile: {
        id: schema.profile.id,
        fullname: schema.profile.fullname,
        email: schema.profile.email,
        username: schema.profile.username,
        avatarUrl: schema.profile.avatarUrl,
        locale: schema.profile.locale
      }
    })
    .from(schema.organizationmember)
    .leftJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
    .where(
      and(
        eq(schema.organizationmember.organizationId, orgId),
        sql`${schema.organizationmember.roleId} != ${ROLE.STUDENT}`
      )
    )
    .orderBy(sql`${schema.organizationmember.id} DESC`);

  return result.map((member) => ({
    id: member.id,
    email: member.profile?.email || member.email || '',
    verified: member.verified,
    roleId: member.roleId,
    profileId: member.profile?.id,
    fullname: member.profile?.fullname || '',
    username: member.profile?.username ?? null,
    avatarUrl: member.profile?.avatarUrl || '',
    locale: member.profile?.locale ?? null,
    lastActiveAt: member.lastActiveAt ?? null,
    invitedAt: member.invitedAt
  }));
};

export type OrganizationTeamMemberRoleRow = {
  id: number;
  email: string | null;
  verified: boolean | null;
  roleId: number;
  profileId: string | null;
};

/**
 * Admin or tutor membership in this org, or null when the row is missing or a student.
 */
export async function getOrganizationTeamMemberById(
  orgId: string,
  memberId: number,
  dbClient: DbOrTxClient = db
): Promise<OrganizationTeamMemberRoleRow | null> {
  try {
    const [member] = await dbClient
      .select({
        id: schema.organizationmember.id,
        email: schema.organizationmember.email,
        verified: schema.organizationmember.verified,
        roleId: schema.organizationmember.roleId,
        profileId: schema.organizationmember.profileId
      })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, orgId),
          eq(schema.organizationmember.id, memberId),
          or(eq(schema.organizationmember.roleId, ROLE.ADMIN), eq(schema.organizationmember.roleId, ROLE.TUTOR))
        )
      )
      .limit(1);

    if (!member) {
      return null;
    }

    return member;
  } catch (error) {
    console.error('getOrganizationTeamMemberById error:', error);
    throw new Error('Failed to fetch organization team member');
  }
}

/**
 * Writes the role and returns the row, or null when it is no longer a team member in this org.
 */
export async function updateOrganizationMemberRole(
  orgId: string,
  memberId: number,
  roleId: number,
  dbClient: DbOrTxClient = db
) {
  try {
    const [updated] = await dbClient
      .update(schema.organizationmember)
      .set({ roleId })
      .where(
        and(
          eq(schema.organizationmember.organizationId, orgId),
          eq(schema.organizationmember.id, memberId),
          or(eq(schema.organizationmember.roleId, ROLE.ADMIN), eq(schema.organizationmember.roleId, ROLE.TUTOR))
        )
      )
      .returning({
        id: schema.organizationmember.id,
        email: schema.organizationmember.email,
        verified: schema.organizationmember.verified,
        roleId: schema.organizationmember.roleId,
        profileId: schema.organizationmember.profileId
      });

    return updated ?? null;
  } catch (error) {
    console.error('updateOrganizationMemberRole error:', error);
    throw new Error('Failed to update organization member role');
  }
}

export async function countOrganizationAdmins(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: count(schema.organizationmember.id) })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, orgId),
          eq(schema.organizationmember.roleId, ROLE.ADMIN),
          ne(schema.organizationmember.status, 'ARCHIVED')
        )
      );

    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('countOrganizationAdmins error:', error);
    throw new Error('Failed to count organization admins');
  }
}

/**
 * Counts active organization members with the student role. Used to enforce per-plan student caps.
 */
export async function lockOrganizationForStudentCapacity(orgId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .for('update')
    .limit(1);
}

function unarchivedStudentConditions(orgId: string) {
  return and(
    eq(schema.organizationmember.organizationId, orgId),
    eq(schema.organizationmember.roleId, ROLE.STUDENT),
    ne(schema.organizationmember.status, 'ARCHIVED')
  );
}

/**
 * Student memberships that occupy a plan seat. Archived members and members
 * who never joined and whose latest invite was revoked or expired are excluded.
 */
export async function countActiveStudents(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: count(schema.organizationmember.id) })
      .from(schema.organizationmember)
      .where(and(unarchivedStudentConditions(orgId), inviteHoldsSeatSql));

    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('countActiveStudents error:', error);
    throw new Error('Failed to count active students');
  }
}

/**
 * Pending admin/tutor invite emails for an organization, lower-cased. Used to
 * avoid counting a re-invite as an extra seat.
 */
export async function listPendingTeamMemberInviteEmails(orgId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  try {
    const rows = await dbClient
      .select({ email: schema.organizationInvite.email })
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, orgId),
          inArray(schema.organizationInvite.roleId, [ROLE.ADMIN, ROLE.TUTOR]),
          isNull(schema.organizationInvite.acceptedAt),
          eq(schema.organizationInvite.isRevoked, false),
          gt(schema.organizationInvite.expiresAt, new Date().toISOString()),
          isNotNull(schema.organizationInvite.email)
        )
      );

    return [...new Set(rows.flatMap((row) => (row.email ? [row.email.toLowerCase()] : [])))];
  } catch (error) {
    console.error('listPendingTeamMemberInviteEmails error:', error);
    throw new Error('Failed to list pending team member invite emails');
  }
}

/**
 * Seat-holding student memberships whose person has not joined yet: added or invited, with no account linked and no
 * revoked or expired latest invite. A subset of `countActiveStudents`.
 */ export async function countNotJoinedSeatHolders(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: count(schema.organizationmember.id) })
      .from(schema.organizationmember)
      .where(and(unarchivedStudentConditions(orgId), isNull(schema.organizationmember.profileId), inviteHoldsSeatSql));

    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('countNotJoinedSeatHolders error:', error);
    throw new Error('Failed to count students who have not joined');
  }
}

/**
 * True for an unarchived student who never joined and whose latest invite was
 * revoked or expired: they hold no seat until re-invited or linked to an account.
 */
export async function hasLapsedStudentInvite(
  orgId: string,
  memberId: number,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ id: schema.organizationmember.id })
      .from(schema.organizationmember)
      .where(
        and(unarchivedStudentConditions(orgId), eq(schema.organizationmember.id, memberId), not(inviteHoldsSeatSql))
      )
      .limit(1);

    return Boolean(row);
  } catch (error) {
    console.error('hasLapsedStudentInvite error:', error);
    throw new Error('Failed to check lapsed student invite');
  }
}

/**
 * Gets verified admin emails for an organization. Used to notify admins about plan-limit events.
 */
export async function getOrganizationAdminEmails(
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<Array<{ email: string; fullname: string }>> {
  try {
    const result = await dbClient
      .select({
        email: schema.organizationmember.email,
        profileEmail: schema.profile.email,
        fullname: schema.profile.fullname
      })
      .from(schema.organizationmember)
      .leftJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
      .where(
        and(
          eq(schema.organizationmember.organizationId, orgId),
          eq(schema.organizationmember.roleId, ROLE.ADMIN),
          eq(schema.organizationmember.verified, true)
        )
      );

    return result
      .map((member) => ({
        email: member.profileEmail || member.email || '',
        fullname: member.fullname || ''
      }))
      .filter((member) => member.email);
  } catch (error) {
    console.error('getOrganizationAdminEmails error:', error);
    throw new Error('Failed to get organization admin emails');
  }
}

/**
 * Student org member matched by profile email or organizationmember.email (for audience invite actions).
 */
export async function getStudentOrganizationMemberByOrgAndEmail(
  orgId: string,
  email: string
): Promise<{ id: number; profileId: string | null; email: string } | null> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) {
    return null;
  }

  try {
    const [row] = await db
      .select({
        id: schema.organizationmember.id,
        profileId: schema.organizationmember.profileId,
        displayEmail: sql<string>`COALESCE(${schema.profile.email}, ${schema.organizationmember.email})`.as(
          'displayEmail'
        )
      })
      .from(schema.organizationmember)
      .leftJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
      .where(
        and(
          eq(schema.organizationmember.organizationId, orgId),
          eq(schema.organizationmember.roleId, ROLE.STUDENT),
          or(eq(schema.organizationmember.email, normalized), eq(schema.profile.email, normalized))
        )
      )
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      profileId: row.profileId,
      email: (row.displayEmail ?? normalized).trim()
    };
  } catch (error) {
    console.error('getStudentOrganizationMemberByOrgAndEmail error:', error);
    throw new Error(
      `Failed to get organization student member: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Gets organizations with optional filters
 * @param filters Filter options (siteName, customDomain, isCustomDomainVerified)
 * @returns Array of organizations with plans
 */
export const getOrganizations = async (filters?: {
  siteName?: string;
  customDomain?: string;
  isCustomDomainVerified?: boolean;
}): Promise<OrganizationWithPlans[]> => {
  const conditions: Parameters<typeof and>[0][] = [];

  if (filters?.siteName) {
    conditions.push(eq(schema.organization.siteName, filters.siteName));
  }

  if (filters?.customDomain) {
    const customDomainConditions: Parameters<typeof and>[0][] = [
      eq(schema.organization.customDomain, filters.customDomain)
    ];
    if (filters.isCustomDomainVerified !== undefined) {
      customDomainConditions.push(eq(schema.organization.isCustomDomainVerified, filters.isCustomDomainVerified));
    }
    conditions.push(and(...customDomainConditions));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const result = await db
    .select({
      organization: schema.organization,
      plan: {
        planName: schema.organizationPlan.planName,
        isActive: schema.organizationPlan.isActive,
        provider: schema.organizationPlan.provider,
        subscriptionId: schema.organizationPlan.subscriptionId,
        customerId: planCustomerIdSql().as('customerId'),
        billingInterval: planBillingIntervalSql
      }
    })
    .from(schema.organization)
    .leftJoin(schema.organizationPlan, eq(schema.organization.id, schema.organizationPlan.orgId))
    .where(whereClause);

  // Group by organization and collect plans into an array
  const organizationMap = new Map<
    string,
    {
      organization: typeof schema.organization.$inferSelect;
      plans: Array<OrganizationPlan>;
    }
  >();

  for (const row of result) {
    const orgId = row.organization.id;

    if (!organizationMap.has(orgId)) {
      organizationMap.set(orgId, {
        organization: row.organization,
        plans: []
      });
    }

    const orgData = organizationMap.get(orgId)!;

    // Add plan to array if it exists (not null)
    if (
      row.plan &&
      (row.plan.planName !== null ||
        row.plan.isActive !== null ||
        row.plan.provider !== null ||
        row.plan.subscriptionId !== null)
    ) {
      orgData.plans.push({
        planName: row.plan.planName,
        isActive: row.plan.isActive,
        provider: row.plan.provider,
        subscriptionId: row.plan.subscriptionId,
        customerId: row.plan.customerId as string | null,
        billingInterval: row.plan.billingInterval
      });
    }
  }

  return Array.from(organizationMap.values()).map(({ organization, plans }) => ({
    ...(organization as TOrganization),
    plans
  }));
};

/**
 * Gets free (BASIC) plan organizations whose active student count exceeds
 * `limit`, in a single query. Free = no active paid plan. Used by maintenance
 * jobs so they don't load every org (or every org's count) and filter in memory.
 */
export const getFreePlanOrganizationsOverStudentLimit = async (
  limit: number
): Promise<Array<TOrganization & { studentCount: number }>> => {
  try {
    const paidOrgIds = db
      .select({ orgId: schema.organizationPlan.orgId })
      .from(schema.organizationPlan)
      .where(and(eq(schema.organizationPlan.isActive, true), ne(schema.organizationPlan.planName, 'BASIC')));

    const studentCount = count(schema.organizationmember.id);
    const rows = await db
      .select({ organization: schema.organization, studentCount })
      .from(schema.organization)
      .innerJoin(
        schema.organizationmember,
        and(
          eq(schema.organizationmember.organizationId, schema.organization.id),
          eq(schema.organizationmember.roleId, ROLE.STUDENT)
        )
      )
      .where(notInArray(schema.organization.id, paidOrgIds))
      .groupBy(schema.organization.id)
      .having(gt(studentCount, limit));

    return rows.map((row) => ({ ...(row.organization as TOrganization), studentCount: Number(row.studentCount) }));
  } catch (error) {
    console.error('getFreePlanOrganizationsOverStudentLimit error:', error);
    throw new Error('Failed to load free-plan organizations over the student limit');
  }
};

/**
 * Gets the first (and typically only) organization - used for self-hosted single-org mode
 * @returns First organization by createdAt, or null if none exist
 */
export const getFirstOrganization = async (): Promise<TOrganization | null> => {
  const [organization] = await db.select().from(schema.organization).orderBy(schema.organization.createdAt).limit(1);

  return organization || null;
};

/**
 * Gets the first organization with plans - for self-hosted single-org mode
 * @returns First organization with plans (by createdAt), or null if none exist
 */
export const getFirstOrganizationWithPlans = async (): Promise<
  (TOrganization & { plans: Array<OrganizationPlan> }) | null
> => {
  // Get the first organization ID (by createdAt) - avoid limit(1) on joined result
  // which would discard plan rows when an org has multiple plans
  const [firstOrg] = await db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .orderBy(schema.organization.createdAt)
    .limit(1);

  if (!firstOrg) return null;

  const result = await db
    .select({
      organization: schema.organization,
      plan: {
        planName: schema.organizationPlan.planName,
        isActive: schema.organizationPlan.isActive,
        provider: schema.organizationPlan.provider,
        subscriptionId: schema.organizationPlan.subscriptionId,
        customerId: planCustomerIdSql().as('customerId'),
        billingInterval: planBillingIntervalSql
      }
    })
    .from(schema.organization)
    .leftJoin(schema.organizationPlan, eq(schema.organization.id, schema.organizationPlan.orgId))
    .where(eq(schema.organization.id, firstOrg.id));

  const organizationMap = new Map<
    string,
    {
      organization: typeof schema.organization.$inferSelect;
      plans: Array<OrganizationPlan>;
    }
  >();

  for (const row of result) {
    const orgId = row.organization.id;
    if (!organizationMap.has(orgId)) {
      organizationMap.set(orgId, {
        organization: row.organization,
        plans: []
      });
    }
    const orgData = organizationMap.get(orgId)!;
    if (
      row.plan &&
      (row.plan.planName !== null ||
        row.plan.isActive !== null ||
        row.plan.provider !== null ||
        row.plan.subscriptionId !== null)
    ) {
      orgData.plans.push({
        planName: row.plan.planName,
        isActive: row.plan.isActive,
        provider: row.plan.provider,
        subscriptionId: row.plan.subscriptionId,
        customerId: row.plan.customerId as string | null,
        billingInterval: row.plan.billingInterval
      });
    }
  }

  const first = Array.from(organizationMap.values())[0];
  return first
    ? ({
        ...(first.organization as TOrganization),
        plans: first.plans
      } as TOrganization & { plans: Array<OrganizationPlan> })
    : null;
};

/**
 * Gets the number of organizations - used for self-hosted to block org creation when org exists
 * @returns Count of organizations
 */
export const getOrganizationCount = async (): Promise<number> => {
  const [result] = await db.select({ count: sql<number>`count(*)::int`.as('count') }).from(schema.organization);

  return result?.count ?? 0;
};

/**
 * Creates a new organization plan
 * @param data Organization plan creation data
 * @param dbClient Optional DB or transaction client for use within transactions
 * @returns Created organization plan record
 */
export const getOrganizationPlanBySubscriptionId = async (
  subscriptionId: string,
  dbClient: DbOrTxClient = db
): Promise<TOrganizationPlan | null> => {
  try {
    const [plan] = await dbClient
      .select()
      .from(schema.organizationPlan)
      .where(eq(schema.organizationPlan.subscriptionId, subscriptionId))
      .limit(1);

    return plan ?? null;
  } catch (error) {
    console.error('getOrganizationPlanBySubscriptionId error:', error);
    throw new Error(`Failed to fetch organization plan: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

/**
 * Gets every active organization plan that has a Polar subscription ID attached.
 * Used by one-off backfills that need to re-verify subscription status against Polar.
 * @param dbClient Optional DB or transaction client for use within transactions
 * @returns Active organization plans with org name/siteName for readable logging
 */
export const getActiveOrganizationPlansWithSubscription = async (
  dbClient: DbOrTxClient = db
): Promise<Array<TOrganizationPlan & { orgName: string; orgSiteName: string | null }>> => {
  try {
    return await dbClient
      .select({
        ...getTableColumns(schema.organizationPlan),
        orgName: schema.organization.name,
        orgSiteName: schema.organization.siteName
      })
      .from(schema.organizationPlan)
      .innerJoin(schema.organization, eq(schema.organization.id, schema.organizationPlan.orgId))
      .where(and(eq(schema.organizationPlan.isActive, true), isNotNull(schema.organizationPlan.subscriptionId)));
  } catch (error) {
    console.error('getActiveOrganizationPlansWithSubscription error:', error);
    throw new Error(
      `Failed to fetch active organization plans: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
};

export const createOrganizationPlan = async (
  data: TNewOrganizationPlan,
  dbClient: DbOrTxClient = db
): Promise<TOrganizationPlan> => {
  const [plan] = await dbClient.insert(schema.organizationPlan).values(data).returning();
  return plan;
};

/**
 * Updates an organization plan by subscription ID
 * @param subscriptionId Subscription ID
 * @param updates Organization plan fields to update
 * @returns Updated organization plan record
 */
export const updateOrganizationPlan = async (
  subscriptionId: string,
  updates: Partial<Pick<TOrganizationPlan, 'isActive' | 'deactivatedAt' | 'payload'>>,
  dbClient: DbOrTxClient = db
): Promise<TOrganizationPlan | null> => {
  const [plan] = await dbClient
    .update(schema.organizationPlan)
    .set({ ...updates, updatedAt: sql`timezone('utc'::text, now())` })
    .where(eq(schema.organizationPlan.subscriptionId, subscriptionId))
    .returning();
  return plan ?? null;
};

const EVENT_MODIFIED_AT_KEYS = ['modifiedAt', 'modified_at'] as const;

/**
 * Reads the subscription's modified timestamp from a Polar payload, whether it is camelCase (SDK-parsed) or
 * snake_case (raw). Returns the original string so sub-millisecond precision survives, or null when absent or invalid.
 */
function getEventModifiedAt(payload: TOrganizationPlan['payload']): string | null {
  const record = payload as Record<string, unknown> | null;

  for (const key of EVENT_MODIFIED_AT_KEYS) {
    const value = record?.[key];

    if (typeof value === 'string' && !Number.isNaN(new Date(value).getTime())) {
      return value;
    }
  }

  return null;
}

function isNotNewerThanEvent(payload: TOrganizationPlan['payload']) {
  const eventModifiedAt = getEventModifiedAt(payload);

  if (!eventModifiedAt) {
    return sql`true`;
  }

  const storedModifiedAt = sql`coalesce(${schema.organizationPlan.payload}->>'modifiedAt', ${schema.organizationPlan.payload}->>'modified_at')`;

  return sql`(${storedModifiedAt} is null or (${storedModifiedAt})::timestamptz <= ${eventModifiedAt}::timestamptz)`;
}

/**
 * Records a failed payment on an organization plan by subscription ID.
 * The first failure timestamp is claimed in one conditional update and kept for later events of the same failure.
 * An event older than the stored subscription state is ignored and the plan is returned unchanged.
 * @param subscriptionId Subscription ID
 * @param payload Payload data to update
 * @returns The plan, or null when the plan does not exist
 */
export const markOrganizationPlanPastDue = async (
  subscriptionId: string,
  payload: TOrganizationPlan['payload'],
  dbClient: DbOrTxClient = db
): Promise<TOrganizationPlan | null> => {
  const notStale = isNotNewerThanEvent(payload);

  const [firstFailure] = await dbClient
    .update(schema.organizationPlan)
    .set({
      payload,
      paymentFailedAt: sql`now()`,
      updatedAt: sql`timezone('utc'::text, now())`
    })
    .where(
      and(
        eq(schema.organizationPlan.subscriptionId, subscriptionId),
        isNull(schema.organizationPlan.paymentFailedAt),
        notStale
      )
    )
    .returning();

  if (firstFailure) {
    return firstFailure;
  }

  const [ongoingFailure] = await dbClient
    .update(schema.organizationPlan)
    .set({ payload, updatedAt: sql`timezone('utc'::text, now())` })
    .where(
      and(
        eq(schema.organizationPlan.subscriptionId, subscriptionId),
        isNotNull(schema.organizationPlan.paymentFailedAt),
        notStale
      )
    )
    .returning();

  if (ongoingFailure) {
    return ongoingFailure;
  }

  const [existing] = await dbClient
    .select()
    .from(schema.organizationPlan)
    .where(eq(schema.organizationPlan.subscriptionId, subscriptionId))
    .limit(1);

  return existing ?? null;
};

const supersedingPlan = alias(schema.organizationPlan, 'superseding_plan');

function hasNoNewerActivePolarPlan() {
  return notExists(
    db
      .select({ id: supersedingPlan.id })
      .from(supersedingPlan)
      .where(
        and(
          eq(supersedingPlan.orgId, schema.organizationPlan.orgId),
          eq(supersedingPlan.isActive, true),
          eq(supersedingPlan.provider, 'polar'),
          gt(supersedingPlan.id, schema.organizationPlan.id)
        )
      )
  );
}

/**
 * Activates an organization plan by subscription ID, switches it to `planName` when given, and clears any recorded
 * payment failure. An event older than the stored subscription state, or for a subscription a newer active Polar
 * plan replaced, is ignored and the plan is returned unchanged.
 * @param subscriptionId Subscription ID
 * @param payload Payload data to update
 * @param planName Plan the subscription now bills for
 * @returns Activated organization plan record, or null when it does not exist
 */
export const activateOrganizationPlan = async (
  subscriptionId: string,
  payload: TOrganizationPlan['payload'],
  planName?: TOrganizationPlan['planName'],
  dbClient: DbOrTxClient = db
): Promise<TOrganizationPlan | null> => {
  const [plan] = await dbClient
    .update(schema.organizationPlan)
    .set({
      isActive: true,
      deactivatedAt: null,
      paymentFailedAt: null,
      payload,
      ...(planName ? { planName } : {}),
      updatedAt: sql`timezone('utc'::text, now())`
    })
    .where(
      and(
        eq(schema.organizationPlan.subscriptionId, subscriptionId),
        isNotNewerThanEvent(payload),
        hasNoNewerActivePolarPlan()
      )
    )
    .returning();

  if (plan) {
    return plan;
  }

  const [existing] = await dbClient
    .select()
    .from(schema.organizationPlan)
    .where(eq(schema.organizationPlan.subscriptionId, subscriptionId))
    .limit(1);

  return existing ?? null;
};

/**
 * Deactivates the org's other active Polar plans that are older than the plan for `keepSubscriptionId`, so the newest
 * subscription is the org's only active Polar plan.
 * @returns The plans that were deactivated
 */
export const deactivateSupersededOrganizationPlans = async (
  orgId: string,
  keepSubscriptionId: string,
  dbClient: DbOrTxClient = db
): Promise<TOrganizationPlan[]> => {
  try {
    const keptPlanId = dbClient
      .select({ id: schema.organizationPlan.id })
      .from(schema.organizationPlan)
      .where(eq(schema.organizationPlan.subscriptionId, keepSubscriptionId));

    return await dbClient
      .update(schema.organizationPlan)
      .set({
        isActive: false,
        deactivatedAt: sql`timezone('utc'::text, now())`,
        updatedAt: sql`timezone('utc'::text, now())`
      })
      .where(
        and(
          eq(schema.organizationPlan.orgId, orgId),
          eq(schema.organizationPlan.isActive, true),
          ne(schema.organizationPlan.subscriptionId, keepSubscriptionId),
          lt(schema.organizationPlan.id, keptPlanId)
        )
      )
      .returning();
  } catch (error) {
    console.error('deactivateSupersededOrganizationPlans error:', error);
    throw new Error('Failed to deactivate superseded organization plans');
  }
};

/**
 * Cancels an organization plan by subscription ID
 * @param subscriptionId Subscription ID
 * @param payload Payload data to update
 * @returns Updated organization plan record
 */
export const cancelOrganizationPlan = async (
  subscriptionId: string,
  payload: TOrganizationPlan['payload'],
  dbClient: DbOrTxClient = db
): Promise<TOrganizationPlan> => {
  const [plan] = await dbClient
    .update(schema.organizationPlan)
    .set({
      isActive: false,
      deactivatedAt: sql`timezone('utc'::text, now())`,
      paymentFailedAt: null,
      payload,
      updatedAt: sql`timezone('utc'::text, now())`
    })
    .where(eq(schema.organizationPlan.subscriptionId, subscriptionId))
    .returning();

  return plan;
};

/**
 * Updates an organization
 * @param id Organization ID
 * @param data Partial organization data to update. When `settings` is provided, it is deep-merged with existing settings.
 * @returns Updated organization record
 */
export const updateOrganization = async (
  id: string,
  data: Partial<TOrganization>,
  dbClient: DbOrTxClient = db
): Promise<TOrganization> => {
  let setData = { ...data };

  if (data.settings !== undefined) {
    const [existing] = await dbClient
      .select({ settings: schema.organization.settings })
      .from(schema.organization)
      .where(eq(schema.organization.id, id))
      .limit(1);

    const existingSettings = (existing?.settings as Record<string, unknown>) ?? {};
    const newSettings = data.settings as Record<string, unknown>;
    const mergedSettings: Record<string, unknown> = { ...existingSettings };
    for (const key of Object.keys(newSettings ?? {})) {
      const existingVal = existingSettings[key];
      const newVal = newSettings[key];
      if (newVal !== undefined) {
        if (
          existingVal &&
          typeof existingVal === 'object' &&
          !Array.isArray(existingVal) &&
          newVal &&
          typeof newVal === 'object' &&
          !Array.isArray(newVal)
        ) {
          mergedSettings[key] = { ...(existingVal as Record<string, unknown>), ...(newVal as Record<string, unknown>) };
        } else {
          mergedSettings[key] = newVal;
        }
      }
    }
    setData = { ...setData, settings: mergedSettings as TOrganization['settings'] };
  }

  const [organization] = await dbClient
    .update(schema.organization)
    .set(setData)
    .where(eq(schema.organization.id, id))
    .returning();

  return organization;
};

/**
 * Get organization plan status for SSO entitlement check
 * @param orgId Organization ID
 * @returns Array of plan records
 */
export const getOrganizationPlanStatus = async (orgId: string, dbClient: DbOrTxClient = db) => {
  const result = await dbClient
    .select({
      planName: schema.organizationPlan.planName,
      isActive: schema.organizationPlan.isActive
    })
    .from(schema.organizationPlan)
    .where(eq(schema.organizationPlan.orgId, orgId));

  return result;
};

/**
 * The organization's active plan. Rows are ordered so the lookup is deterministic when a legacy row and a paid
 * subscription are both still active.
 */
export const getActiveOrganizationPlan = async (orgId: string, dbClient: DbOrTxClient = db) => {
  const [plan] = await dbClient
    .select()
    .from(schema.organizationPlan)
    .where(and(eq(schema.organizationPlan.orgId, orgId), eq(schema.organizationPlan.isActive, true)))
    .orderBy(
      desc(schema.organizationPlan.isActive),
      desc(schema.organizationPlan.updatedAt),
      desc(schema.organizationPlan.id)
    )
    .limit(1);

  if (plan) return plan;

  // Secondary organizations inherit their primary's plan.
  const [org] = await dbClient
    .select({ parentOrganizationId: schema.organization.parentOrganizationId })
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .limit(1);

  if (!org?.parentOrganizationId) return null;

  const [parentPlan] = await dbClient
    .select()
    .from(schema.organizationPlan)
    .where(and(eq(schema.organizationPlan.orgId, org.parentOrganizationId), eq(schema.organizationPlan.isActive, true)))
    .limit(1);

  return parentPlan ?? null;
};

/**
 * Gets organization members by profile IDs
 * @param orgId Organization ID
 * @param profileIds Array of profile IDs to look up
 * @returns Array of { profileId, email } for matching members
 */
export async function getOrgMembersByProfileIds(orgId: string, profileIds: string[], dbClient: DbOrTxClient = db) {
  try {
    if (profileIds.length === 0) return [];

    return dbClient
      .select({
        profileId: schema.organizationmember.profileId,
        email: schema.organizationmember.email,
        roleId: schema.organizationmember.roleId
      })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, orgId),
          inArray(schema.organizationmember.profileId, profileIds)
        )
      );
  } catch (error) {
    console.error('getOrgMembersByProfileIds error:', error);
    throw new Error(
      `Failed to get org members by profile IDs: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export type TOrganizationMemberByEmail = {
  normalizedEmail: string;
  profileId: string | null;
  roleId: number;
  status: OrganizationMemberStatus;
  /** See `hasLapsedStudentInvite`. */
  hasLapsedInvite: boolean;
};

/**
 * Resolves organization members matching normalized emails (profile email or organizationmember.email).
 */
export async function getOrganizationMembersByNormalizedEmails(
  orgId: string,
  emails: string[],
  dbClient: DbOrTxClient = db
): Promise<TOrganizationMemberByEmail[]> {
  try {
    if (emails.length === 0) return [];

    const normalized = [...new Set(emails.map((e) => e.toLowerCase().trim()).filter(Boolean))];

    const rows = await dbClient
      .select({
        roleId: schema.organizationmember.roleId,
        profileId: schema.organizationmember.profileId,
        status: schema.organizationmember.status,
        matchEmail: sql<string>`lower(trim(coalesce(${schema.profile.email}, ${schema.organizationmember.email})))`.as(
          'matchEmail'
        ),
        inviteHoldsSeat: inviteHoldsSeatSql.as('inviteHoldsSeat')
      })
      .from(schema.organizationmember)
      .leftJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
      .where(
        and(
          eq(schema.organizationmember.organizationId, orgId),
          inArray(sql`lower(trim(coalesce(${schema.profile.email}, ${schema.organizationmember.email})))`, normalized)
        )
      );

    return rows.map((row) => ({
      normalizedEmail: row.matchEmail,
      profileId: row.profileId,
      roleId: row.roleId,
      status: row.status,
      hasLapsedInvite: row.roleId === ROLE.STUDENT && row.status !== 'ARCHIVED' && !row.inviteHoldsSeat
    }));
  } catch (error) {
    console.error('getOrganizationMembersByNormalizedEmails error:', error);
    throw new Error(
      `Failed to get organization members by emails: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Organization members for the given profile ids, in the same shape as `getOrganizationMembersByNormalizedEmails`,
 * so callers can classify staff, archived and joined members the same way whichever identifier they received.
 */
export async function getOrganizationMembersByProfileIds(
  orgId: string,
  profileIds: string[]
): Promise<TOrganizationMemberByEmail[]> {
  const uniqueProfileIds = [...new Set(profileIds.filter(Boolean))];
  if (uniqueProfileIds.length === 0) return [];

  try {
    const rows = await db
      .select({
        roleId: schema.organizationmember.roleId,
        profileId: schema.organizationmember.profileId,
        status: schema.organizationmember.status,
        matchEmail: sql<string>`lower(trim(coalesce(${schema.profile.email}, ${schema.organizationmember.email})))`.as(
          'matchEmail'
        ),
        inviteHoldsSeat: inviteHoldsSeatSql.as('inviteHoldsSeat')
      })
      .from(schema.organizationmember)
      .leftJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
      .where(
        and(
          eq(schema.organizationmember.organizationId, orgId),
          inArray(schema.organizationmember.profileId, uniqueProfileIds)
        )
      );

    return rows.map((row) => ({
      normalizedEmail: row.matchEmail,
      profileId: row.profileId,
      roleId: row.roleId,
      status: row.status,
      hasLapsedInvite: row.roleId === ROLE.STUDENT && row.status !== 'ARCHIVED' && !row.inviteHoldsSeat
    }));
  } catch (error) {
    console.error('getOrganizationMembersByProfileIds error:', error);
    throw new Error(
      `Failed to get organization members by profile ids: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Sets `landingpage.hero.video` in one statement, keeping every other landing page field. `null` removes it.
 * @returns the stored video, or undefined when the organization does not exist.
 */
export async function setOrganizationLandingHeroVideo(
  orgId: string,
  video: Record<string, unknown> | null,
  dbClient: DbOrTxClient = db
) {
  try {
    const landingpage = sql`coalesce(${schema.organization.landingpage}, '{}'::jsonb)`;
    const hero = sql`coalesce(${landingpage}->'hero', '{}'::jsonb)`;
    const nextHero =
      video === null
        ? sql`${hero} - 'video'`
        : sql`${hero} || jsonb_build_object('video', ${JSON.stringify(video)}::jsonb)`;

    const [updated] = await dbClient
      .update(schema.organization)
      .set({ landingpage: sql`jsonb_set(${landingpage}, '{hero}', ${nextHero})` })
      .where(eq(schema.organization.id, orgId))
      .returning({ landingpage: schema.organization.landingpage });

    return updated;
  } catch (error) {
    console.error('setOrganizationLandingHeroVideo error:', error);
    throw new Error('Failed to set the landing page hero video');
  }
}
