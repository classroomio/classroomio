import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { listAccountOrgIdsFor } from '@cio/db/queries/limits';
import {
  addPurchasedTranscriptionMinutes,
  findTranscriptionPurchaseByOrderId,
  findTranscriptionUsageByMediaJob,
  getOrganizationTranscriptionEnabled,
  getTranscriptionBalance,
  grantWelcomeTranscriptionMinutes,
  insertTranscriptionPurchase,
  insertTranscriptionUsage,
  listTranscriptionPurchases,
  listTranscriptionUsage,
  lockTranscriptionBalance,
  markTranscriptionPurchaseRefunded,
  removePurchasedTranscriptionMinutes,
  setOrganizationTranscriptionEnabled,
  sumPendingTranscriptionMinutes,
  sumTranscriptionAllowanceMinutes,
  sumTranscriptionMinutesUsed
} from '@cio/db/queries/transcription';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';
import {
  TRANSCRIPTION_WELCOME_MINUTES,
  canBuyTranscriptionMinutes,
  getTranscriptionPackForProductId,
  getsTranscriptionWelcomeMinutes,
  transcriptionMinutesForDuration
} from '@cio/utils/plans';

import { env } from '../../config/env';
import { getEffectiveOrgLimits } from '../organization/effective-limits';

export type TranscriptionSummary = {
  enabled: boolean;
  planName: string | null;
  /** False on self-hosted instances, where transcription is not counted. */
  metered: boolean;
  /** Minutes included each month; null when unlimited. */
  monthlyMinutes: number | null;
  monthlyMinutesUsed: number;
  /** Included minutes left this month; null when unlimited. */
  monthlyMinutesRemaining: number | null;
  purchasedMinutes: number;
  /** Minutes held by transcriptions that are queued or running. */
  pendingMinutes: number;
  /** Minutes a new transcription can use now; null when unlimited. */
  availableMinutes: number | null;
  /** Every minute transcribed this month, whatever paid for it. */
  minutesUsedThisMonth: number;
  periodStart: string;
  periodEnd: string;
  canBuyMinutes: boolean;
  welcomeMinutesGranted: boolean;
};

type TMinutePool = {
  planName: string | null;
  accountRootId: string;
  accountOrgIds: string[];
  monthlyLimit: number;
  monthlyUsed: number;
  purchasedMinutes: number;
  pendingMinutes: number;
};

function isMetered(): boolean {
  return env.PUBLIC_IS_SELFHOSTED !== 'true';
}

function endOfMonthUtc(periodStart: Date): Date {
  return new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1));
}

function includedMinutesLeft(pool: TMinutePool): number {
  return Math.max(0, pool.monthlyLimit - pool.monthlyUsed);
}

function availableMinutes(pool: TMinutePool): number {
  if (!Number.isFinite(pool.monthlyLimit)) return Infinity;

  return Math.max(0, includedMinutesLeft(pool) + pool.purchasedMinutes - pool.pendingMinutes);
}

async function readMinutePool(
  orgId: string,
  dbClient: DbOrTxClient,
  lock: boolean,
  perspectiveMediaJobId?: string
): Promise<TMinutePool> {
  const effective = await getEffectiveOrgLimits(orgId, dbClient);
  const balance = lock
    ? await lockTranscriptionBalance(effective.accountRootId, dbClient)
    : await getTranscriptionBalance(effective.accountRootId, dbClient);
  const monthlyUsed = await sumTranscriptionAllowanceMinutes(
    effective.accountRootId,
    startOfCurrentMonthUtc(),
    dbClient
  );
  const pendingMinutes = await sumPendingTranscriptionMinutes(effective.accountOrgIds, perspectiveMediaJobId, dbClient);

  return {
    planName: effective.planName,
    accountRootId: effective.accountRootId,
    accountOrgIds: effective.accountOrgIds,
    monthlyLimit: effective.limits.transcriptionMinutes.limit,
    monthlyUsed,
    purchasedMinutes: balance?.purchasedMinutes ?? 0,
    pendingMinutes
  };
}

export async function getTranscriptionSummary(orgId: string): Promise<TranscriptionSummary> {
  const enabled = await getOrganizationTranscriptionEnabled(orgId);
  const pool = await readMinutePool(orgId, db, false);
  const periodStart = startOfCurrentMonthUtc();
  const minutesUsedThisMonth = await sumTranscriptionMinutesUsed(pool.accountRootId, periodStart);
  const balance = await getTranscriptionBalance(pool.accountRootId);
  const metered = isMetered();
  const unlimited = !metered || !Number.isFinite(pool.monthlyLimit);
  const available = unlimited ? null : availableMinutes(pool);

  return {
    enabled,
    planName: pool.planName,
    metered,
    monthlyMinutes: unlimited ? null : pool.monthlyLimit,
    monthlyMinutesUsed: pool.monthlyUsed,
    monthlyMinutesRemaining: unlimited ? null : includedMinutesLeft(pool),
    purchasedMinutes: pool.purchasedMinutes,
    pendingMinutes: pool.pendingMinutes,
    availableMinutes: available,
    minutesUsedThisMonth,
    periodStart: periodStart.toISOString(),
    periodEnd: endOfMonthUtc(periodStart).toISOString(),
    canBuyMinutes: metered && canBuyTranscriptionMinutes(pool.planName),
    welcomeMinutesGranted: Boolean(balance?.welcomeGrantedAt)
  };
}

/**
 * Refuses a new transcription when the organization has transcription turned off, or when the account doesn't have
 * enough minutes left for the video once the transcriptions already queued or running are counted. Run it inside the
 * transaction that creates the run: it locks the account's balance, so two requests can't both spend the last minutes.
 * @throws AppError 403 TRANSCRIPTION_DISABLED, 402 TRANSCRIPTION_MINUTES_EXHAUSTED
 */
export async function assertCanStartTranscription(
  orgId: string,
  durationSeconds: number | null | undefined,
  tx: DbOrTxClient
): Promise<void> {
  const enabled = await getOrganizationTranscriptionEnabled(orgId, tx);
  if (!enabled) {
    throw new AppError(
      'Video transcription is turned off for this organization. An admin can turn it on in Settings > Video.',
      ErrorCodes.TRANSCRIPTION_DISABLED,
      403
    );
  }

  if (!isMetered()) return;

  const pool = await readMinutePool(orgId, tx, true);
  const available = availableMinutes(pool);
  const needed = transcriptionMinutesForDuration(durationSeconds);

  if (needed <= available) return;

  throw new AppError(
    `This video needs ${needed} transcription minutes and the account has ${available} left. Buy more minutes in Settings > Video.`,
    ErrorCodes.TRANSCRIPTION_MINUTES_EXHAUSTED,
    402
  );
}

/**
 * Whether the account can pay for transcribing a video of this length right now. Used before an automatic run reaches
 * the provider, since a run nobody asked for must not spend minutes the account doesn't have. Pass the run's own
 * `mediaJobId` so its reserved minutes don't count against it and a run that was already charged, such as a retry after
 * a later failure, is always allowed to finish.
 */
export async function canAffordTranscription(
  orgId: string,
  durationSeconds: number | null | undefined,
  mediaJobId?: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  if (!isMetered()) return true;

  if (mediaJobId && (await findTranscriptionUsageByMediaJob(mediaJobId, dbClient))) return true;

  const pool = await readMinutePool(orgId, dbClient, false, mediaJobId);
  const needed = transcriptionMinutesForDuration(durationSeconds);

  return needed <= availableMinutes(pool);
}

export type ChargeTranscriptionRunInput = {
  mediaJobId: string;
  orgId: string;
  assetId: string | null;
  triggeredBy: string | null;
  durationSeconds: number;
};

/**
 * Charges one finished transcription for the audio the provider transcribed: from the month's included minutes first,
 * then from bought minutes. Charging the same run again does nothing. Minutes neither covers are recorded as unpaid
 * rather than taken below zero.
 */
export async function chargeTranscriptionRun(input: ChargeTranscriptionRunInput): Promise<void> {
  if (!isMetered()) return;

  const minutes = transcriptionMinutesForDuration(input.durationSeconds);

  await db.transaction(async (tx) => {
    const pool = await readMinutePool(input.orgId, tx, true);
    const alreadyCharged = await findTranscriptionUsageByMediaJob(input.mediaJobId, tx);
    if (alreadyCharged) return;

    const fromIncluded = Number.isFinite(pool.monthlyLimit) ? Math.min(minutes, includedMinutesLeft(pool)) : minutes;
    const fromPurchased = Math.min(minutes - fromIncluded, pool.purchasedMinutes);
    const unpaid = minutes - fromIncluded - fromPurchased;

    const usage = await insertTranscriptionUsage(
      {
        orgId: input.orgId,
        accountOrgId: pool.accountRootId,
        mediaJobId: input.mediaJobId,
        assetId: input.assetId,
        triggeredBy: input.triggeredBy,
        durationSeconds: Math.round(input.durationSeconds),
        minutes,
        allowanceMinutes: fromIncluded,
        purchasedMinutes: fromPurchased,
        unpaidMinutes: unpaid
      },
      tx
    );

    if (usage && fromPurchased > 0) {
      await removePurchasedTranscriptionMinutes(pool.accountRootId, fromPurchased, tx);
    }
  });
}

/**
 * Turns transcription on or off for one organization. The first time an account on Starter, Growth, Scale or
 * Enterprise turns it on, it gets the one-time welcome minutes.
 */
export async function setTranscriptionEnabled(orgId: string, enabled: boolean): Promise<TranscriptionSummary> {
  const updated = await setOrganizationTranscriptionEnabled(orgId, enabled);
  if (updated === null) {
    throw new AppError('Organization not found', ErrorCodes.NOT_FOUND, 404);
  }

  if (enabled && isMetered()) {
    const effective = await getEffectiveOrgLimits(orgId);

    if (getsTranscriptionWelcomeMinutes(effective.planName)) {
      await grantWelcomeTranscriptionMinutes(effective.accountRootId, TRANSCRIPTION_WELCOME_MINUTES);
    }
  }

  return getTranscriptionSummary(orgId);
}

export type TranscriptionHistoryQuery = { page: number; limit: number };

/**
 * One page of the account's charged runs and bought packs, newest first. An organization that is not the account's
 * primary sees only its own runs and no packs, since packs are bought by the account.
 */
export async function getTranscriptionHistory(orgId: string, query: TranscriptionHistoryQuery) {
  const [accountRootId] = await listAccountOrgIdsFor(orgId);
  const rootId = accountRootId ?? orgId;
  const isPrimary = rootId === orgId;
  const window = { limit: query.limit + 1, offset: (query.page - 1) * query.limit };
  const [usageRows, purchaseRows] = await Promise.all([
    listTranscriptionUsage(rootId, window, isPrimary ? undefined : orgId),
    isPrimary ? listTranscriptionPurchases(rootId, window) : Promise.resolve([])
  ]);

  return {
    usage: usageRows.slice(0, query.limit),
    purchases: purchaseRows.slice(0, query.limit),
    page: query.page,
    limit: query.limit,
    hasMoreUsage: usageRows.length > query.limit,
    hasMorePurchases: purchaseRows.length > query.limit
  };
}

export type RecordTranscriptionPurchaseInput = {
  orgId: string;
  triggeredBy: string | null;
  providerOrderId: string;
  productId: string;
  amountCents: number;
  currency: string;
  payload?: Record<string, unknown>;
};

/**
 * Records a paid Polar order for a transcription pack and adds its minutes to the account. The minutes come from the
 * pack table for the ordered product, and a repeated order id adds nothing.
 * @throws AppError 400 when the product is not a transcription pack
 */
export async function recordTranscriptionPurchase(
  input: RecordTranscriptionPurchaseInput
): Promise<{ recorded: boolean; minutes: number }> {
  const pack = getTranscriptionPackForProductId(input.productId);
  if (!pack) {
    throw new AppError('Product is not a transcription pack', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return db.transaction(async (tx) => {
    const [accountRootId] = await listAccountOrgIdsFor(input.orgId, tx);
    const rootId = accountRootId ?? input.orgId;
    const purchase = await insertTranscriptionPurchase(
      {
        orgId: rootId,
        triggeredBy: input.triggeredBy,
        providerOrderId: input.providerOrderId,
        productId: input.productId,
        minutes: pack.minutes,
        amountCents: input.amountCents,
        currency: input.currency,
        payload: input.payload ?? null
      },
      tx
    );

    if (!purchase) return { recorded: false, minutes: pack.minutes };

    await addPurchasedTranscriptionMinutes(rootId, pack.minutes, tx);

    return { recorded: true, minutes: pack.minutes };
  });
}

/**
 * Removes a refunded pack's minutes from the account, as far as they are still unspent.
 * @throws AppError 409 when the order has not been recorded yet, so a refund that overtook its purchase is retried
 * instead of dropped and then credited by the purchase retry
 */
export async function refundTranscriptionPurchase(providerOrderId: string): Promise<{ refunded: boolean }> {
  return db.transaction(async (tx) => {
    const purchase = await markTranscriptionPurchaseRefunded(providerOrderId, tx);

    if (!purchase) {
      const existing = await findTranscriptionPurchaseByOrderId(providerOrderId, tx);
      if (existing?.refundedAt) return { refunded: false };

      throw new AppError(
        'This order has no recorded purchase yet; retry once the paid event lands',
        ErrorCodes.TRANSCRIPTION_REFUND_BEFORE_PURCHASE,
        409
      );
    }

    await removePurchasedTranscriptionMinutes(purchase.orgId, purchase.minutes, tx);

    return { refunded: true };
  });
}
