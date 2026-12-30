import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';

import * as schema from '@db/schema';
import { db, type DbOrTxClient } from '@db/drizzle';

function toOrgIdList(orgIds: string | string[]): string[] {
  return Array.isArray(orgIds) ? orgIds : [orgIds];
}

/** Waits until the account's other open charges have committed, and holds back later ones until this transaction ends. */
export async function waitForEarlierCharges(tx: Pick<DbOrTxClient, 'execute'>, accountRootId: string): Promise<void> {
  const lockKey = `ai_credit_charge:${accountRootId}`;

  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
}

/** Cost units used since `since` by one organization, or by every organization in the list. */
export async function getMonthlyTokenUsage(
  orgIds: string | string[],
  since: Date,
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    const [row] = await dbClient
      .select({
        total: sql<number>`COALESCE(SUM(COALESCE(${schema.aiTokenUsage.costUnits}, ${schema.aiTokenUsage.promptTokens} + ${schema.aiTokenUsage.completionTokens})), 0)`
      })
      .from(schema.aiTokenUsage)
      .where(
        and(
          inArray(schema.aiTokenUsage.orgId, toOrgIdList(orgIds)),
          gte(schema.aiTokenUsage.createdAt, since.toISOString())
        )
      );

    return Number(row?.total ?? 0);
  } catch (error) {
    console.error('getMonthlyTokenUsage error:', error);
    throw new Error('Failed to get monthly token usage');
  }
}

export async function getDailyTokenUsageHistory(
  orgId: string,
  since: Date
): Promise<{ date: string; tokens: number }[]> {
  try {
    const rows = await db
      .select({
        date: sql<string>`DATE(${schema.aiTokenUsage.createdAt})`,
        tokens: sql<number>`SUM(COALESCE(${schema.aiTokenUsage.costUnits}, ${schema.aiTokenUsage.promptTokens} + ${schema.aiTokenUsage.completionTokens}))`
      })
      .from(schema.aiTokenUsage)
      .where(and(eq(schema.aiTokenUsage.orgId, orgId), gte(schema.aiTokenUsage.createdAt, since.toISOString())))
      .groupBy(sql`DATE(${schema.aiTokenUsage.createdAt})`)
      .orderBy(sql`DATE(${schema.aiTokenUsage.createdAt})`);

    return rows.map((row) => ({ date: String(row.date), tokens: Number(row.tokens) }));
  } catch (error) {
    console.error('getDailyTokenUsageHistory error:', error);
    throw new Error('Failed to get daily token usage history');
  }
}

/** Purchased credits held by one organization, or by every organization in the list. */
export async function getOrgCreditBalance(orgIds: string | string[], dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ balance: sql<number>`COALESCE(SUM(${schema.aiCreditBalance.balance}), 0)` })
      .from(schema.aiCreditBalance)
      .where(inArray(schema.aiCreditBalance.orgId, toOrgIdList(orgIds)));

    return Number(row?.balance ?? 0);
  } catch (error) {
    console.error('getOrgCreditBalance error:', error);
    throw new Error('Failed to get org credit balance');
  }
}

export interface InsertTokenUsageParams {
  orgId: string;
  accountOrgIds: string[];
  creditOrgId: string;
  userId: string;
  courseId: string;
  promptTokens: number;
  completionTokens: number;
  costUnits: number;
  model: string;
  planAllowance: number;
  since: Date;
}

export async function insertTokenUsageAndDrainCredits(
  params: InsertTokenUsageParams,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient.transaction(async (tx) => {
      await tx.insert(schema.aiTokenUsage).values({
        orgId: params.orgId,
        userId: params.userId,
        courseId: params.courseId,
        promptTokens: params.promptTokens,
        completionTokens: params.completionTokens,
        costUnits: params.costUnits,
        model: params.model
      });

      await waitForEarlierCharges(tx, params.creditOrgId);

      const [usageRow] = await tx
        .select({
          total: sql<number>`COALESCE(SUM(COALESCE(${schema.aiTokenUsage.costUnits}, ${schema.aiTokenUsage.promptTokens} + ${schema.aiTokenUsage.completionTokens})), 0)`
        })
        .from(schema.aiTokenUsage)
        .where(
          and(
            inArray(schema.aiTokenUsage.orgId, params.accountOrgIds),
            gte(schema.aiTokenUsage.createdAt, params.since.toISOString())
          )
        );

      const monthlyUsageAfter = Number(usageRow?.total ?? 0);
      const monthlyUsageBefore = monthlyUsageAfter - params.costUnits;
      const allowanceRemainingBefore = Math.max(0, params.planAllowance - monthlyUsageBefore);
      const overflow = Math.max(0, params.costUnits - allowanceRemainingBefore);

      if (overflow <= 0) {
        return;
      }

      const balances = await tx
        .select({ orgId: schema.aiCreditBalance.orgId, balance: schema.aiCreditBalance.balance })
        .from(schema.aiCreditBalance)
        .where(inArray(schema.aiCreditBalance.orgId, params.accountOrgIds))
        .orderBy(asc(schema.aiCreditBalance.orgId))
        .for('update');
      const drainOrder = [
        ...balances.filter((row) => row.orgId === params.creditOrgId),
        ...balances.filter((row) => row.orgId !== params.creditOrgId)
      ];

      let remainingOverflow = overflow;
      for (const row of drainOrder) {
        if (remainingOverflow <= 0) break;

        const drained = Math.min(row.balance, remainingOverflow);
        if (drained <= 0) continue;

        await tx
          .update(schema.aiCreditBalance)
          .set({
            balance: sql`GREATEST(0, ${schema.aiCreditBalance.balance} - ${drained})`,
            updatedAt: new Date().toISOString()
          })
          .where(eq(schema.aiCreditBalance.orgId, row.orgId));
        remainingOverflow -= drained;
      }
    });
  } catch (error) {
    console.error('insertTokenUsageAndDrainCredits error:', error);
    throw new Error('Failed to record token usage');
  }
}
