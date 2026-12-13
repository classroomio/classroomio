import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import * as schema from '@db/schema';
import { toLogSafeError } from '@cio/utils/errors';
import { db } from '@db/drizzle';
import { listAccountOrgIdsFor } from '../limits/account-usage';

export interface CreditPurchaseInput {
  orgId: string;
  triggeredBy?: string | null;
  provider?: 'polar';
  providerOrderId: string;
  tokens: number;
  quantity: number;
  unitPriceCents: number;
  currency: string;
  payload?: Record<string, unknown>;
}

export async function findCreditPurchaseByOrderId(providerOrderId: string) {
  try {
    const [row] = await db
      .select()
      .from(schema.aiCreditPurchase)
      .where(eq(schema.aiCreditPurchase.providerOrderId, providerOrderId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('findCreditPurchaseByOrderId error:', toLogSafeError(error));
    throw new Error('Failed to find credit purchase');
  }
}

export async function createCreditPurchase(input: CreditPurchaseInput) {
  try {
    const [row] = await db
      .insert(schema.aiCreditPurchase)
      .values({
        orgId: input.orgId,
        triggeredBy: input.triggeredBy ?? null,
        provider: input.provider ?? 'polar',
        providerOrderId: input.providerOrderId,
        tokens: input.tokens,
        quantity: input.quantity,
        unitPriceCents: input.unitPriceCents,
        currency: input.currency,
        payload: input.payload ?? null
      })
      .returning();

    return row;
  } catch (error) {
    console.error('createCreditPurchase error:', toLogSafeError(error));
    throw new Error('Failed to create credit purchase');
  }
}

/** Purchase totals for one organization, or for every organization in the list. */
export async function summarizePurchases(orgIds: string | string[]) {
  try {
    const [row] = await db
      .select({
        totalPurchasedTokens: sql<number>`COALESCE(SUM(${schema.aiCreditPurchase.tokens}), 0)`,
        totalSpentCents: sql<number>`COALESCE(SUM(${schema.aiCreditPurchase.unitPriceCents} * ${schema.aiCreditPurchase.quantity}), 0)`,
        lastPurchaseAt: sql<string | null>`MAX(${schema.aiCreditPurchase.createdAt})`
      })
      .from(schema.aiCreditPurchase)
      .where(
        and(
          inArray(schema.aiCreditPurchase.orgId, Array.isArray(orgIds) ? orgIds : [orgIds]),
          isNull(schema.aiCreditPurchase.refundedAt)
        )
      );

    return {
      totalPurchasedTokens: Number(row?.totalPurchasedTokens ?? 0),
      totalSpentCents: Number(row?.totalSpentCents ?? 0),
      lastPurchaseAt: row?.lastPurchaseAt ?? null
    };
  } catch (error) {
    console.error('summarizePurchases error:', toLogSafeError(error));
    throw new Error('Failed to summarize purchases');
  }
}

export async function listCreditPurchases(orgId: string, limit = 50) {
  try {
    return db
      .select()
      .from(schema.aiCreditPurchase)
      .where(eq(schema.aiCreditPurchase.orgId, orgId))
      .orderBy(desc(schema.aiCreditPurchase.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('listCreditPurchases error:', toLogSafeError(error));
    throw new Error('Failed to list credit purchases');
  }
}

/**
 * Inserts purchase row and applies balance in one transaction. Caller checks idempotency first. Credits are held on
 * the account root, so a purchase made for any academy lands in the pool every academy of the account draws from.
 */
export async function insertCreditPurchaseAndApplyBalance(input: CreditPurchaseInput) {
  try {
    return await db.transaction(async (tx) => {
      const [accountRootId] = await listAccountOrgIdsFor(input.orgId, tx);
      const creditOrgId = accountRootId ?? input.orgId;

      const [purchase] = await tx
        .insert(schema.aiCreditPurchase)
        .values({
          orgId: creditOrgId,
          triggeredBy: input.triggeredBy ?? null,
          provider: input.provider ?? 'polar',
          providerOrderId: input.providerOrderId,
          tokens: input.tokens,
          quantity: input.quantity,
          unitPriceCents: input.unitPriceCents,
          currency: input.currency,
          payload: input.payload ?? null
        })
        .returning();

      const [existingBalance] = await tx
        .select({ id: schema.aiCreditBalance.id })
        .from(schema.aiCreditBalance)
        .where(eq(schema.aiCreditBalance.orgId, creditOrgId))
        .limit(1);

      if (existingBalance) {
        await tx
          .update(schema.aiCreditBalance)
          .set({
            balance: sql`${schema.aiCreditBalance.balance} + ${input.tokens}`,
            updatedAt: new Date().toISOString()
          })
          .where(eq(schema.aiCreditBalance.orgId, creditOrgId));
      } else {
        await tx.insert(schema.aiCreditBalance).values({ orgId: creditOrgId, balance: input.tokens });
      }

      return purchase;
    });
  } catch (error) {
    console.error('insertCreditPurchaseAndApplyBalance error:', toLogSafeError(error));
    throw new Error('Failed to record credit purchase');
  }
}

/**
 * Marks a purchase refunded and takes its tokens back from the organization balance in one
 * transaction. Returns null when the order is unknown or was already refunded, so a retried
 * webhook never deducts twice. The balance floors at zero.
 */
export async function refundCreditPurchaseByOrderId(providerOrderId: string) {
  try {
    return await db.transaction(async (tx) => {
      const [refunded] = await tx
        .update(schema.aiCreditPurchase)
        .set({ refundedAt: new Date().toISOString() })
        .where(
          and(eq(schema.aiCreditPurchase.providerOrderId, providerOrderId), isNull(schema.aiCreditPurchase.refundedAt))
        )
        .returning();

      if (!refunded) return null;

      await tx
        .update(schema.aiCreditBalance)
        .set({
          balance: sql`GREATEST(0, ${schema.aiCreditBalance.balance} - ${refunded.tokens})`,
          updatedAt: new Date().toISOString()
        })
        .where(eq(schema.aiCreditBalance.orgId, refunded.orgId));

      return refunded;
    });
  } catch (error) {
    console.error('refundCreditPurchaseByOrderId error:', toLogSafeError(error));
    throw new Error('Failed to refund credit purchase');
  }
}
