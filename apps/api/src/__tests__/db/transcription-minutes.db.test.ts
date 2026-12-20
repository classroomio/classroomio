import { randomUUID } from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { startTranscriptionOnlyMediaJob } from '@cio/core/services/jobs/media-jobs';
import {
  assertCanStartTranscription,
  chargeTranscriptionRun,
  getTranscriptionSummary,
  recordTranscriptionPurchase,
  refundTranscriptionPurchase,
  setTranscriptionEnabled
} from '@cio/core/services/transcription/transcription-minutes';
import { TRANSCRIPTION_PACKS } from '@cio/utils/plans';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type TPlan = 'BASIC' | 'EARLY_ADOPTER' | 'STARTER' | 'GROWTH' | 'SCALE' | 'ENTERPRISE';

describe.skipIf(!shouldRun)('transcription minutes (database)', () => {
  let primaryId: string;
  let childId: string;

  async function setPlan(planName: TPlan) {
    await db.insert(schema.organizationPlan).values({ orgId: primaryId, planName, isActive: true });
  }

  async function addVideo(orgId: string, durationSeconds: number | null) {
    const [asset] = await db
      .insert(schema.asset)
      .values({
        organizationId: orgId,
        kind: 'video',
        provider: 'upload',
        storageKey: `${randomUUID()}/source.mp4`,
        durationSeconds
      })
      .returning();

    return asset;
  }

  async function addRunningTranscription(orgId: string, assetId: string) {
    const [job] = await db
      .insert(schema.mediaJob)
      .values({ organizationId: orgId, assetId, kind: 'transcription', status: 'running' })
      .returning();

    return job;
  }

  async function transcriptionError(orgId: string, durationSeconds: number) {
    return db
      .transaction((tx) => assertCanStartTranscription(orgId, durationSeconds, tx))
      .then(() => null)
      .catch((error: { code?: string }) => error.code ?? 'UNKNOWN');
  }

  beforeEach(async () => {
    primaryId = randomUUID();
    childId = randomUUID();
    await db.insert(schema.organization).values({
      id: primaryId,
      name: `Primary ${primaryId.slice(0, 8)}`,
      siteName: `primary-${primaryId.slice(0, 8)}`
    });
    await db.insert(schema.organization).values({
      id: childId,
      name: `Child ${childId.slice(0, 8)}`,
      siteName: `child-${childId.slice(0, 8)}`,
      parentOrganizationId: primaryId
    });
  });

  afterEach(async () => {
    const orgIds = [primaryId, childId];
    await db.delete(schema.transcriptionUsage).where(inArray(schema.transcriptionUsage.accountOrgId, orgIds));
    await db
      .delete(schema.transcriptionMinutePurchase)
      .where(inArray(schema.transcriptionMinutePurchase.orgId, orgIds));
    await db.delete(schema.transcriptionMinuteBalance).where(inArray(schema.transcriptionMinuteBalance.orgId, orgIds));
    await db.delete(schema.mediaJob).where(inArray(schema.mediaJob.organizationId, orgIds));
    await db.delete(schema.asset).where(inArray(schema.asset.organizationId, orgIds));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, orgIds));
    await db
      .delete(schema.organization)
      .where(or(eq(schema.organization.id, childId), eq(schema.organization.id, primaryId)));
  });

  it('is off by default for a new organization', async () => {
    await setPlan('STARTER');

    expect(await transcriptionError(primaryId, 60)).toBe('TRANSCRIPTION_DISABLED');
    expect((await getTranscriptionSummary(primaryId)).enabled).toBe(false);
  });

  it('lets a video through only when the month has enough included minutes', async () => {
    await setPlan('STARTER');
    await setTranscriptionEnabled(primaryId, true);

    expect(await transcriptionError(primaryId, 50 * 60)).toBeNull();
    expect(await transcriptionError(primaryId, 91 * 60)).toBe('TRANSCRIPTION_MINUTES_EXHAUSTED');
  });

  it('gives the welcome minutes once, and never to Early Adopter', async () => {
    await setPlan('STARTER');
    await setTranscriptionEnabled(primaryId, true);
    await setTranscriptionEnabled(primaryId, false);
    const summary = await setTranscriptionEnabled(primaryId, true);

    expect(summary.purchasedMinutes).toBe(30);
    expect(summary.monthlyMinutes).toBe(60);
    expect(summary.availableMinutes).toBe(90);

    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, primaryId));
    await db.delete(schema.transcriptionMinuteBalance).where(eq(schema.transcriptionMinuteBalance.orgId, primaryId));
    await setPlan('EARLY_ADOPTER');
    const earlyAdopter = await setTranscriptionEnabled(primaryId, true);

    expect(earlyAdopter.monthlyMinutes).toBe(0);
    expect(earlyAdopter.purchasedMinutes).toBe(0);
    expect(earlyAdopter.availableMinutes).toBe(0);
    expect(await transcriptionError(primaryId, 60)).toBe('TRANSCRIPTION_MINUTES_EXHAUSTED');
  });

  it('counts minutes held by running transcriptions across the account', async () => {
    await setPlan('STARTER');
    await setTranscriptionEnabled(childId, true);
    const running = await addVideo(primaryId, 80 * 60);
    await addRunningTranscription(primaryId, running.id);

    const summary = await getTranscriptionSummary(childId);

    expect(summary.pendingMinutes).toBe(80);
    expect(summary.availableMinutes).toBe(10);
    expect(await transcriptionError(childId, 11 * 60)).toBe('TRANSCRIPTION_MINUTES_EXHAUSTED');
    expect(await transcriptionError(childId, 10 * 60)).toBeNull();
  });

  it('charges included minutes first, then bought minutes, once per run', async () => {
    await setPlan('STARTER');
    await setTranscriptionEnabled(primaryId, true);
    const video = await addVideo(primaryId, 75 * 60);
    const job = await addRunningTranscription(primaryId, video.id);
    const charge = {
      mediaJobId: job.id,
      orgId: primaryId,
      assetId: video.id,
      triggeredBy: null,
      durationSeconds: 75 * 60 - 20
    };

    await chargeTranscriptionRun(charge);
    await chargeTranscriptionRun(charge);

    const usage = await db
      .select()
      .from(schema.transcriptionUsage)
      .where(eq(schema.transcriptionUsage.mediaJobId, job.id));
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ minutes: 75, allowanceMinutes: 60, purchasedMinutes: 15, unpaidMinutes: 0 });

    const summary = await getTranscriptionSummary(primaryId);
    expect(summary.monthlyMinutesRemaining).toBe(0);
    expect(summary.purchasedMinutes).toBe(15);
    expect(summary.minutesUsedThisMonth).toBe(75);
  });

  it('records minutes nothing covers as unpaid instead of going below zero', async () => {
    await setPlan('EARLY_ADOPTER');
    const video = await addVideo(primaryId, 600);
    const job = await addRunningTranscription(primaryId, video.id);

    await chargeTranscriptionRun({
      mediaJobId: job.id,
      orgId: primaryId,
      assetId: video.id,
      triggeredBy: null,
      durationSeconds: 600
    });

    const [usage] = await db
      .select()
      .from(schema.transcriptionUsage)
      .where(eq(schema.transcriptionUsage.mediaJobId, job.id));
    expect(usage).toMatchObject({ minutes: 10, allowanceMinutes: 0, purchasedMinutes: 0, unpaidMinutes: 10 });
  });

  it('adds a bought pack once per order, to the account root, and takes it back on refund', async () => {
    await setPlan('EARLY_ADOPTER');
    const pack = TRANSCRIPTION_PACKS[1];
    const purchase = {
      orgId: childId,
      triggeredBy: null,
      providerOrderId: `order-${randomUUID()}`,
      productId: pack.productId,
      amountCents: pack.priceUsdCents,
      currency: 'USD'
    };

    expect(await recordTranscriptionPurchase(purchase)).toEqual({ recorded: true, minutes: pack.minutes });
    expect(await recordTranscriptionPurchase(purchase)).toEqual({ recorded: false, minutes: pack.minutes });
    expect((await getTranscriptionSummary(primaryId)).purchasedMinutes).toBe(pack.minutes);

    expect(await refundTranscriptionPurchase(purchase.providerOrderId)).toEqual({ refunded: true });
    expect(await refundTranscriptionPurchase(purchase.providerOrderId)).toEqual({ refunded: false });
    expect((await getTranscriptionSummary(childId)).purchasedMinutes).toBe(0);
  });

  it('refunds a pack whose refund arrived before its purchase was recorded', async () => {
    await setPlan('EARLY_ADOPTER');
    const pack = TRANSCRIPTION_PACKS[1];
    const providerOrderId = `order-${randomUUID()}`;
    const purchase = {
      orgId: primaryId,
      triggeredBy: null,
      providerOrderId,
      productId: pack.productId,
      amountCents: pack.priceUsdCents,
      currency: 'USD'
    };

    expect(await refundTranscriptionPurchase(providerOrderId)).toEqual({ refunded: false });

    expect(await recordTranscriptionPurchase(purchase)).toEqual({ recorded: false, minutes: pack.minutes });
    expect((await getTranscriptionSummary(primaryId)).purchasedMinutes).toBe(0);

    const [row] = await db
      .select()
      .from(schema.transcriptionMinutePurchase)
      .where(eq(schema.transcriptionMinutePurchase.providerOrderId, providerOrderId));
    expect(row.refundedAt).not.toBeNull();
  });

  it('refuses an order for a product that is not a transcription pack', async () => {
    await expect(
      recordTranscriptionPurchase({
        orgId: primaryId,
        triggeredBy: null,
        providerOrderId: `order-${randomUUID()}`,
        productId: 'not-a-pack',
        amountCents: 100,
        currency: 'USD'
      })
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('lets only one of two simultaneous requests spend the last minutes', async () => {
    const previousKey = process.env.ASSEMBLYAI_API_KEY;
    process.env.ASSEMBLYAI_API_KEY = 'test-key';

    try {
      await setPlan('STARTER');
      await setTranscriptionEnabled(primaryId, true);
      await setTranscriptionEnabled(childId, true);
      await db
        .update(schema.transcriptionMinuteBalance)
        .set({ purchasedMinutes: 0 })
        .where(eq(schema.transcriptionMinuteBalance.orgId, primaryId));
      const first = await addVideo(primaryId, 40 * 60);
      const second = await addVideo(childId, 40 * 60);

      const results = await Promise.allSettled([
        startTranscriptionOnlyMediaJob({ organizationId: primaryId, assetId: first.id, triggeredByProfileId: null }),
        startTranscriptionOnlyMediaJob({ organizationId: childId, assetId: second.id, triggeredByProfileId: null })
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
      expect(rejected.reason).toMatchObject({ code: 'TRANSCRIPTION_MINUTES_EXHAUSTED' });
    } finally {
      process.env.ASSEMBLYAI_API_KEY = previousKey;
    }
  });
});
