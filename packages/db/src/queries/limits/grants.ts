import * as schema from '@db/schema';

import { and, eq, exists, gt, isNull, ne, or, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

export type ActiveLimitGrants = {
  addons: Array<{ limitKey: string; amount: number }>;
  overrides: Array<{ limitKey: string; amount: number }>;
};

/**
 * Active limit grants for an account root: every Polar add-on subscription that is still active (amount per unit
 * times quantity) and every entitlement override that is in force. An override with an expiry counts until that date;
 * one without counts while the account root has an active paid plan. Ended grants are simply absent.
 */
export async function listActiveLimitGrants(
  accountRootId: string,
  dbClient: DbOrTxClient = db
): Promise<ActiveLimitGrants> {
  const [addonRows, overrideRows] = await Promise.all([
    dbClient
      .select({
        limitKey: schema.organizationAddon.limitKey,
        amountPerUnit: schema.organizationAddon.amountPerUnit,
        quantity: schema.organizationAddon.quantity
      })
      .from(schema.organizationAddon)
      .where(and(eq(schema.organizationAddon.orgId, accountRootId), eq(schema.organizationAddon.isActive, true))),
    dbClient
      .select({ limitKey: schema.orgEntitlementOverride.limitKey, amount: schema.orgEntitlementOverride.amount })
      .from(schema.orgEntitlementOverride)
      .where(
        and(
          eq(schema.orgEntitlementOverride.orgId, accountRootId),
          or(
            gt(schema.orgEntitlementOverride.expiresAt, sql`now()`),
            and(
              isNull(schema.orgEntitlementOverride.expiresAt),
              exists(
                dbClient
                  .select({ id: schema.organizationPlan.id })
                  .from(schema.organizationPlan)
                  .where(
                    and(
                      eq(schema.organizationPlan.orgId, accountRootId),
                      eq(schema.organizationPlan.isActive, true),
                      ne(schema.organizationPlan.planName, 'BASIC')
                    )
                  )
              )
            )
          )
        )
      )
  ]);

  return {
    addons: addonRows.map((row) => ({ limitKey: row.limitKey, amount: row.amountPerUnit * row.quantity })),
    overrides: overrideRows.map((row) => ({ limitKey: row.limitKey, amount: Number(row.amount) }))
  };
}

export type UpsertOrganizationAddonInput = {
  orgId: string;
  subscriptionId: string;
  productId: string;
  limitKey: string;
  amountPerUnit: number;
  quantity: number;
  isActive: boolean;
  currentPeriodEnd: string | null;
  payload: Record<string, unknown>;
};

/** Records the state of an add-on subscription from a verified provider event, keyed on its subscription id. */
export async function upsertOrganizationAddon(input: UpsertOrganizationAddonInput, dbClient: DbOrTxClient = db) {
  const [row] = await dbClient
    .insert(schema.organizationAddon)
    .values(input)
    .onConflictDoUpdate({
      target: schema.organizationAddon.subscriptionId,
      set: {
        productId: input.productId,
        limitKey: input.limitKey,
        amountPerUnit: input.amountPerUnit,
        quantity: input.quantity,
        isActive: input.isActive,
        currentPeriodEnd: input.currentPeriodEnd,
        payload: input.payload,
        updatedAt: sql`now()`
      },
      setWhere: eq(schema.organizationAddon.orgId, input.orgId)
    })
    .returning();

  return row ?? null;
}

export type InsertOrgEntitlementOverrideInput = {
  orgId: string;
  limitKey: string;
  amount: number;
  expiresAt: string | null;
  note: string;
};

/** Writes one entitlement override. Called only by the grant script; no API route reaches it. */
export async function insertOrgEntitlementOverride(
  input: InsertOrgEntitlementOverrideInput,
  dbClient: DbOrTxClient = db
) {
  const [row] = await dbClient.insert(schema.orgEntitlementOverride).values(input).returning();

  return row;
}
