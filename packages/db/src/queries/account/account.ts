import * as schema from '@db/schema';

import type { TNewOrganization, TOrganization } from '@db/types';
import { and, count, eq, or } from 'drizzle-orm';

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

export async function deleteSecondaryOrganization(orgId: string): Promise<{ deleted: boolean; reason?: string }> {
  try {
    const [row] = await db
      .select({
        id: schema.organization.id,
        parentOrganizationId: schema.organization.parentOrganizationId
      })
      .from(schema.organization)
      .where(eq(schema.organization.id, orgId))
      .limit(1);

    if (!row) {
      return { deleted: false, reason: 'NOT_FOUND' };
    }

    if (!row.parentOrganizationId) {
      return { deleted: false, reason: 'IS_PRIMARY' };
    }

    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    return { deleted: true };
  } catch (error) {
    console.error('deleteSecondaryOrganization error:', error);
    throw new Error(`Failed to delete organization: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
