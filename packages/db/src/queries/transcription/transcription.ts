import * as schema from '@db/schema';

import { and, desc, eq, gte, inArray, isNull, ne, sql } from 'drizzle-orm';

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
 * duration in whole minutes, at least one minute per run. Besides requested runs, it holds the minutes of automatic
 * runs whose transcription step is in flight. When `perspectiveMediaJobId` names a run asking whether it can proceed,
 * that run's own hold is left out, and an in-flight automatic run counts only if it started first, so two runs
 * cannot both pass for minutes that cover one.
 */
export async function sumPendingTranscriptionMinutes(
  accountOrgIds: string[],
  perspectiveMediaJobId?: string,
  dbClient: DbOrTxClient = db
): Promise<number> {
  if (accountOrgIds.length === 0) return 0;

  const ownStepStart = perspectiveMediaJobId
    ? sql`(SELECT own.started_at FROM ${schema.jobStep} own WHERE own.domain = 'media' AND own.step_key = 'transcribe-audio' AND own.run_id = ${perspectiveMediaJobId})`
    : sql`NULL`;
  const startedBeforeSelf = perspectiveMediaJobId
    ? sql`AND (step.started_at < ${ownStepStart} OR (step.started_at = ${ownStepStart} AND step.run_id < ${perspectiveMediaJobId}))`
    : sql``;

  const [row] = await dbClient
    .select({
      total: sql<number>`COALESCE(SUM(GREATEST(1, CEIL(COALESCE(${schema.asset.durationSeconds}, 0) / 60.0))), 0)`
    })
    .from(schema.mediaJob)
    .innerJoin(schema.asset, eq(schema.asset.id, schema.mediaJob.assetId))
    .where(
      and(
        inArray(schema.mediaJob.organizationId, accountOrgIds),
        inArray(schema.mediaJob.status, ['queued', 'running']),
        perspectiveMediaJobId ? ne(schema.mediaJob.id, perspectiveMediaJobId) : undefined,
        sql`NOT EXISTS (SELECT 1 FROM ${schema.transcriptionUsage} WHERE ${schema.transcriptionUsage.mediaJobId} = ${schema.mediaJob.id})`,
        sql`(${schema.mediaJob.kind} = 'transcription' OR EXISTS (SELECT 1 FROM ${schema.jobStep} step WHERE step.domain = 'media' AND step.step_key = 'transcribe-audio' AND step.status = 'running' AND step.run_id = ${schema.mediaJob.id} ${startedBeforeSelf}))`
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

export async function findTranscriptionPurchaseByOrderId(providerOrderId: string, tx: DbOrTxClient) {
  const [row] = await tx
    .select()
    .from(schema.transcriptionMinutePurchase)
    .where(eq(schema.transcriptionMinutePurchase.providerOrderId, providerOrderId));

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

export type TTranscriptionHistoryPage = { limit: number; offset: number };

/**
 * One page of charged runs, newest first. Pass `onlyOrgId` to keep the rows of a single organization of the account.
 */
export async function listTranscriptionUsage(
  accountOrgId: string,
  page: TTranscriptionHistoryPage,
  onlyOrgId?: string,
  dbClient: DbOrTxClient = db
) {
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
    .leftJoin(schema.organization, eq(schema.organization.id, schema.transcriptionUsage.orgId))
    .leftJoin(schema.asset, eq(schema.asset.id, schema.transcriptionUsage.assetId))
    .leftJoin(schema.profile, eq(schema.profile.id, schema.transcriptionUsage.triggeredBy))
    .where(
      and(
        eq(schema.transcriptionUsage.accountOrgId, accountOrgId),
        onlyOrgId ? eq(schema.transcriptionUsage.orgId, onlyOrgId) : undefined
      )
    )
    .orderBy(desc(schema.transcriptionUsage.createdAt), desc(schema.transcriptionUsage.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** One page of bought packs, newest first. */
export async function listTranscriptionPurchases(
  accountOrgId: string,
  page: TTranscriptionHistoryPage,
  dbClient: DbOrTxClient = db
) {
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
    .orderBy(desc(schema.transcriptionMinutePurchase.createdAt), desc(schema.transcriptionMinutePurchase.id))
    .limit(page.limit)
    .offset(page.offset);
}
