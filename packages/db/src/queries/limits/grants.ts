import * as schema from '@db/schema';

import { and, eq, exists, gt, isNull, ne, or, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

export type ActiveLimitGrants = {
  addons: Array<{ limitKey: string; amount: number }>;
  overrides: Array<{ limitKey: string; amount: number }>;
};

/**
 * Active limit grants for an account root: every Polar add-on subscription that is still active and inside its paid period (amount per unit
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
      .where(
        and(
          eq(schema.organizationAddon.orgId, accountRootId),
          eq(schema.organizationAddon.isActive, true),
          or(
            isNull(schema.organizationAddon.currentPeriodEnd),
            gt(schema.organizationAddon.currentPeriodEnd, sql`now()`)
          )
        )
      ),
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

function getPayloadModifiedAt(payload: Record<string, unknown>): string | null {
  for (const key of ['modifiedAt', 'modified_at']) {
    const value = payload[key];

    if (typeof value === 'string' && !Number.isNaN(new Date(value).getTime())) return value;
  }

  return null;
}

function isNotNewerThanAddonEvent(payload: Record<string, unknown>) {
  const eventModifiedAt = getPayloadModifiedAt(payload);

  if (!eventModifiedAt) return sql`true`;

  const storedModifiedAt = sql`coalesce(${schema.organizationAddon.payload}->>'modifiedAt', ${schema.organizationAddon.payload}->>'modified_at')`;

  return sql`(${storedModifiedAt} is null or (${storedModifiedAt})::timestamptz <= ${eventModifiedAt}::timestamptz)`;
}

/**
 * Records the state of an add-on subscription from a verified provider event, keyed on its subscription id. An event
 * older than the stored state is ignored and the stored row is returned unchanged. Returns null when the subscription
 * belongs to another organization.
 */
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
      setWhere: and(eq(schema.organizationAddon.orgId, input.orgId), isNotNewerThanAddonEvent(input.payload))
    })
    .returning();

  if (row) return row;

  const [existing] = await dbClient
    .select()
    .from(schema.organizationAddon)
    .where(
      and(
        eq(schema.organizationAddon.subscriptionId, input.subscriptionId),
        eq(schema.organizationAddon.orgId, input.orgId)
      )
    )
    .limit(1);

  return existing ?? null;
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
