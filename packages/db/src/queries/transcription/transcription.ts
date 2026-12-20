import * as schema from '@db/schema';

import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

export type TTranscriptionBalanceRow = typeof schema.transcriptionMinuteBalance.$inferSelect;
export type TTranscriptionUsageInsert = typeof schema.transcriptionUsage.$inferInsert;
export type TTranscriptionPurchaseInsert = typeof schema.transcriptionMinutePurchase.$inferInsert;

export async function getOrganizationTranscriptionEnabled(
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const [row] = await dbClient
    .select({ transcriptionEnabled: schema.organization.transcriptionEnabled })
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .limit(1);

  return row?.transcriptionEnabled ?? false;
}

export async function setOrganizationTranscriptionEnabled(
  orgId: string,
  enabled: boolean,
  dbClient: DbOrTxClient = db
): Promise<boolean | null> {
  const [row] = await dbClient
    .update(schema.organization)
    .set({ transcriptionEnabled: enabled })
    .where(eq(schema.organization.id, orgId))
    .returning({ transcriptionEnabled: schema.organization.transcriptionEnabled });

  return row?.transcriptionEnabled ?? null;
}

export async function getTranscriptionBalance(
  accountOrgId: string,
  dbClient: DbOrTxClient = db
): Promise<TTranscriptionBalanceRow | null> {
  const [row] = await dbClient
    .select()
    .from(schema.transcriptionMinuteBalance)
    .where(eq(schema.transcriptionMinuteBalance.orgId, accountOrgId))
    .limit(1);

  return row ?? null;
}

/**
 * Creates the account's balance row when it has none and locks it until the transaction ends, so every spend and top-up
 * for the account runs one at a time.
 */
export async function lockTranscriptionBalance(
  accountOrgId: string,
  tx: DbOrTxClient
): Promise<TTranscriptionBalanceRow> {
  await tx
    .insert(schema.transcriptionMinuteBalance)
    .values({ orgId: accountOrgId })
    .onConflictDoNothing({ target: schema.transcriptionMinuteBalance.orgId });

  const [row] = await tx
    .select()
    .from(schema.transcriptionMinuteBalance)
    .where(eq(schema.transcriptionMinuteBalance.orgId, accountOrgId))
    .for('update');

  return row;
}

export async function addPurchasedTranscriptionMinutes(
  accountOrgId: string,
  minutes: number,
  tx: DbOrTxClient
): Promise<void> {
  await tx
    .insert(schema.transcriptionMinuteBalance)
    .values({ orgId: accountOrgId, purchasedMinutes: minutes })
    .onConflictDoUpdate({
      target: schema.transcriptionMinuteBalance.orgId,
      set: {
        purchasedMinutes: sql`${schema.transcriptionMinuteBalance.purchasedMinutes} + ${minutes}`,
        updatedAt: sql`now()`
      }
    });
}

/** Removes up to `minutes` bought minutes; the balance never goes below zero. */
export async function removePurchasedTranscriptionMinutes(
  accountOrgId: string,
  minutes: number,
  tx: DbOrTxClient
): Promise<void> {
  await tx
    .update(schema.transcriptionMinuteBalance)
    .set({
      purchasedMinutes: sql`GREATEST(0, ${schema.transcriptionMinuteBalance.purchasedMinutes} - ${minutes})`,
      updatedAt: sql`now()`
    })
    .where(eq(schema.transcriptionMinuteBalance.orgId, accountOrgId));
}

/** Adds the one-time welcome minutes. Returns false when the account already had them. */
export async function grantWelcomeTranscriptionMinutes(
  accountOrgId: string,
  minutes: number,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const rows = await dbClient
    .insert(schema.transcriptionMinuteBalance)
    .values({ orgId: accountOrgId, purchasedMinutes: minutes, welcomeGrantedAt: sql`now()` })
    .onConflictDoUpdate({
      target: schema.transcriptionMinuteBalance.orgId,
      set: {
        purchasedMinutes: sql`${schema.transcriptionMinuteBalance.purchasedMinutes} + ${minutes}`,
        welcomeGrantedAt: sql`now()`,
        updatedAt: sql`now()`
      },
      setWhere: isNull(schema.transcriptionMinuteBalance.welcomeGrantedAt)
    })
    .returning({ id: schema.transcriptionMinuteBalance.id });

  return rows.length > 0;
}

/** Included minutes the account has used since `since`. */
export async function sumTranscriptionAllowanceMinutes(
  accountOrgId: string,
  since: Date,
  dbClient: DbOrTxClient = db
): Promise<number> {
  const [row] = await dbClient
    .select({ total: sql<number>`COALESCE(SUM(${schema.transcriptionUsage.allowanceMinutes}), 0)` })
    .from(schema.transcriptionUsage)
    .where(
      and(
        eq(schema.transcriptionUsage.accountOrgId, accountOrgId),
        gte(schema.transcriptionUsage.createdAt, since.toISOString())
      )
    );

  return Number(row?.total ?? 0);
}

/** All minutes the account has transcribed since `since`, whatever paid for them. */
export async function sumTranscriptionMinutesUsed(
  accountOrgId: string,
  since: Date,
  dbClient: DbOrTxClient = db
): Promise<number> {
  const [row] = await dbClient
    .select({ total: sql<number>`COALESCE(SUM(${schema.transcriptionUsage.minutes}), 0)` })
    .from(schema.transcriptionUsage)
    .where(
      and(
        eq(schema.transcriptionUsage.accountOrgId, accountOrgId),
        gte(schema.transcriptionUsage.createdAt, since.toISOString())
      )
    );

  return Number(row?.total ?? 0);
}

/**
 * Minutes held by transcription runs that are queued or running and not yet charged, estimated from each video's
 * duration in whole minutes, at least one minute per run.
 */
export async function sumPendingTranscriptionMinutes(
  accountOrgIds: string[],
  dbClient: DbOrTxClient = db
): Promise<number> {
  if (accountOrgIds.length === 0) return 0;

  const [row] = await dbClient
    .select({
      total: sql<number>`COALESCE(SUM(GREATEST(1, CEIL(COALESCE(${schema.asset.durationSeconds}, 0) / 60.0))), 0)`
    })
    .from(schema.mediaJob)
    .innerJoin(schema.asset, eq(schema.asset.id, schema.mediaJob.assetId))
    .where(
      and(
        inArray(schema.mediaJob.organizationId, accountOrgIds),
        eq(schema.mediaJob.kind, 'transcription'),
        inArray(schema.mediaJob.status, ['queued', 'running']),
        sql`NOT EXISTS (SELECT 1 FROM ${schema.transcriptionUsage} WHERE ${schema.transcriptionUsage.mediaJobId} = ${schema.mediaJob.id})`
      )
    );

  return Number(row?.total ?? 0);
}

export async function findTranscriptionUsageByMediaJob(mediaJobId: string, dbClient: DbOrTxClient = db) {
  const [row] = await dbClient
    .select()
    .from(schema.transcriptionUsage)
    .where(eq(schema.transcriptionUsage.mediaJobId, mediaJobId))
    .limit(1);

  return row ?? null;
}

/** Records one run's charge. Returns null when the run was already charged. */
export async function insertTranscriptionUsage(values: TTranscriptionUsageInsert, tx: DbOrTxClient) {
  const [row] = await tx
    .insert(schema.transcriptionUsage)
    .values(values)
    .onConflictDoNothing({ target: schema.transcriptionUsage.mediaJobId })
    .returning();

  return row ?? null;
}

/** Records a purchase. Returns null when the order was already recorded. */
export async function insertTranscriptionPurchase(values: TTranscriptionPurchaseInsert, tx: DbOrTxClient) {
  const [row] = await tx
    .insert(schema.transcriptionMinutePurchase)
    .values(values)
    .onConflictDoNothing({ target: schema.transcriptionMinutePurchase.providerOrderId })
    .returning();

  return row ?? null;
}

/** Marks a purchase refunded. Returns null when the order is unknown or was already refunded. */
export async function markTranscriptionPurchaseRefunded(providerOrderId: string, tx: DbOrTxClient) {
  const [row] = await tx
    .update(schema.transcriptionMinutePurchase)
    .set({ refundedAt: sql`now()` })
    .where(
      and(
        eq(schema.transcriptionMinutePurchase.providerOrderId, providerOrderId),
        isNull(schema.transcriptionMinutePurchase.refundedAt)
      )
    )
    .returning();

  return row ?? null;
}

/** Keeps a refund whose purchase has not been recorded yet, so the purchase can be refunded when it lands. */
export async function recordTranscriptionRefundMarker(providerOrderId: string, tx: DbOrTxClient) {
  const [row] = await tx
    .insert(schema.transcriptionMinuteRefund)
    .values({ providerOrderId })
    .onConflictDoNothing({ target: schema.transcriptionMinuteRefund.providerOrderId })
    .returning();

  return row ?? null;
}

/** Removes and reports the refund kept for an order. */
export async function takeTranscriptionRefundMarker(providerOrderId: string, tx: DbOrTxClient): Promise<boolean> {
  const [row] = await tx
    .delete(schema.transcriptionMinuteRefund)
    .where(eq(schema.transcriptionMinuteRefund.providerOrderId, providerOrderId))
    .returning();

  return Boolean(row);
}

export async function listTranscriptionUsage(accountOrgId: string, limit = 50, dbClient: DbOrTxClient = db) {
  return dbClient
    .select({
      id: schema.transcriptionUsage.id,
      orgId: schema.transcriptionUsage.orgId,
      orgName: schema.organization.name,
      assetId: schema.transcriptionUsage.assetId,
      assetTitle: schema.asset.title,
      triggeredByName: schema.profile.fullname,
      durationSeconds: schema.transcriptionUsage.durationSeconds,
      minutes: schema.transcriptionUsage.minutes,
      allowanceMinutes: schema.transcriptionUsage.allowanceMinutes,
      purchasedMinutes: schema.transcriptionUsage.purchasedMinutes,
      unpaidMinutes: schema.transcriptionUsage.unpaidMinutes,
      createdAt: schema.transcriptionUsage.createdAt
    })
    .from(schema.transcriptionUsage)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.transcriptionUsage.orgId))
    .leftJoin(schema.asset, eq(schema.asset.id, schema.transcriptionUsage.assetId))
    .leftJoin(schema.profile, eq(schema.profile.id, schema.transcriptionUsage.triggeredBy))
    .where(eq(schema.transcriptionUsage.accountOrgId, accountOrgId))
    .orderBy(desc(schema.transcriptionUsage.createdAt))
    .limit(limit);
}

export async function listTranscriptionPurchases(accountOrgId: string, limit = 50, dbClient: DbOrTxClient = db) {
  return dbClient
    .select({
      id: schema.transcriptionMinutePurchase.id,
      minutes: schema.transcriptionMinutePurchase.minutes,
      amountCents: schema.transcriptionMinutePurchase.amountCents,
      currency: schema.transcriptionMinutePurchase.currency,
      refundedAt: schema.transcriptionMinutePurchase.refundedAt,
      createdAt: schema.transcriptionMinutePurchase.createdAt
    })
    .from(schema.transcriptionMinutePurchase)
    .where(eq(schema.transcriptionMinutePurchase.orgId, accountOrgId))
    .orderBy(desc(schema.transcriptionMinutePurchase.createdAt))
    .limit(limit);
}
