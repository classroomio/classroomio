import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { recordFlatCostUnits, recordTokenUsage } from '@cio/core/services/agent/usage';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const ALLOWANCE = 1000;
const USED_BEFORE = 500;
const CREDITS = 100_000;
const MODEL = 'a-model-without-a-multiplier';

describe.skipIf(!shouldRun)('AI charges that overlap at the plan allowance (database)', () => {
  const userId = randomUUID();
  const courseId = randomUUID();
  let organizationIds: string[] = [];

  async function addOrganization(parentOrganizationId: string | null = null) {
    const id = randomUUID();
    const label = `ai-charge-${id.slice(0, 8)}`;
    await db.insert(schema.organization).values({ id, name: label, siteName: label, parentOrganizationId });
    organizationIds.push(id);

    return id;
  }

  async function addAccount(credits = CREDITS) {
    const rootId = await addOrganization();
    await db.insert(schema.organizationPlan).values({
      orgId: rootId,
      planName: 'GROWTH',
      isActive: true,
      payload: { aiTokenAllowance: ALLOWANCE }
    });
    await db.insert(schema.aiCreditBalance).values({ orgId: rootId, balance: credits });
    await chargeTokens(rootId, USED_BEFORE);

    return rootId;
  }

  function chargeTokens(orgId: string, tokens: number) {
    const usage = { promptTokens: tokens, completionTokens: 0, totalTokens: tokens };

    return recordTokenUsage(orgId, userId, courseId, usage, MODEL);
  }

  const chargeFlat = (orgId: string, units: number) => recordFlatCostUnits(orgId, userId, courseId, units, MODEL);

  async function creditsLeft(orgId: string) {
    const [row] = await db.select().from(schema.aiCreditBalance).where(eq(schema.aiCreditBalance.orgId, orgId));

    return row.balance;
  }

  /** Counts the connections that wait for the given one, directly or behind another that does. */
  async function waitingBehind(holderPid: number) {
    const [row] = await db.execute<{ waiting: number }>(
      sql`with recursive queue as (
            select ${holderPid}::int as pid
            union
            select activity.pid from pg_stat_activity activity
            join queue on queue.pid = any(pg_blocking_pids(activity.pid))
          )
          select count(*)::int - 1 as waiting from queue`
    );

    return row.waiting;
  }

  function throwFirstFailure(results: PromiseSettledResult<void>[]) {
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }

  async function chargeAtOnce(charges: Promise<void>[]) {
    const results = await Promise.allSettled(charges);
    throwFirstFailure(results);
  }

  /**
   * Runs the charges so that each has started before any can finish, by holding the credit balance meanwhile.
   * The independent charge must finish while the balance is still held.
   */
  async function overlap(balanceOrgId: string, charges: (() => Promise<void>)[], independent?: () => Promise<void>) {
    const started: Promise<PromiseSettledResult<void>[]>[] = [];
    const start = (group: (() => Promise<void>)[]) => {
      const settled = Promise.allSettled(group.map((charge) => charge()));
      started.push(settled);

      return settled;
    };

    try {
      await db.transaction(async (tx) => {
        const [holder] = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
        await tx
          .select()
          .from(schema.aiCreditBalance)
          .where(eq(schema.aiCreditBalance.orgId, balanceOrgId))
          .for('update');
        start(charges);
        await vi.waitFor(async () => expect(await waitingBehind(holder.pid)).toBe(charges.length), { timeout: 5_000 });
        if (!independent) return;

        let finished = false;
        void start([independent]).then(() => (finished = true));
        await vi.waitFor(() => expect(finished).toBe(true), { timeout: 5_000 });
      });
    } finally {
      await Promise.all(started);
    }
    const results = await Promise.all(started);
    throwFirstFailure(results.flat());
  }

  beforeEach(() => {
    organizationIds = [];
  });

  afterEach(async () => {
    const children = organizationIds.slice(1);
    await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, organizationIds));
    await db.delete(schema.aiCreditBalance).where(inArray(schema.aiCreditBalance.orgId, organizationIds));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, organizationIds));
    if (children.length > 0) await db.delete(schema.organization).where(inArray(schema.organization.id, children));
    await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
  });

  it('takes the whole excess when a token charge and a flat charge overlap', async () => {
    const orgId = await addAccount();
    await overlap(orgId, [() => chargeTokens(orgId, 800), () => chargeFlat(orgId, 900)]);

    expect(CREDITS - (await creditsLeft(orgId))).toBe(USED_BEFORE + 800 + 900 - ALLOWANCE);
  });

  it('takes the whole excess when two academies of one account overlap', async () => {
    const rootId = await addAccount();
    const academyId = await addOrganization(rootId);
    await overlap(rootId, [() => chargeTokens(rootId, 800), () => chargeTokens(academyId, 900)]);

    expect(CREDITS - (await creditsLeft(rootId))).toBe(USED_BEFORE + 800 + 900 - ALLOWANCE);
  });

  it('takes the whole excess of many charges at once', async () => {
    const orgId = await addAccount();
    await chargeAtOnce(
      Array.from({ length: 30 }, (_, at) => (at % 2 ? chargeTokens(orgId, 100) : chargeFlat(orgId, 100)))
    );

    expect(CREDITS - (await creditsLeft(orgId))).toBe(USED_BEFORE + 30 * 100 - ALLOWANCE);
  });

  it('takes no credits while the charges together stay inside the allowance', async () => {
    const orgId = await addAccount();
    await chargeAtOnce(Array.from({ length: 5 }, () => chargeTokens(orgId, 100)));

    expect(await creditsLeft(orgId)).toBe(CREDITS);
  });

  it('stops at zero when the excess is more than the credits', async () => {
    const orgId = await addAccount(300);
    await overlap(orgId, [() => chargeTokens(orgId, 800), () => chargeTokens(orgId, 900)]);

    expect(await creditsLeft(orgId)).toBe(0);
  });

  it('does not make another account wait', async () => {
    const orgId = await addAccount();
    const otherOrgId = await addAccount();
    await overlap(orgId, [() => chargeTokens(orgId, 800), () => chargeTokens(orgId, 900)], () =>
      chargeTokens(otherOrgId, 700)
    );

    expect(CREDITS - (await creditsLeft(otherOrgId))).toBe(USED_BEFORE + 700 - ALLOWANCE);
  });
});
