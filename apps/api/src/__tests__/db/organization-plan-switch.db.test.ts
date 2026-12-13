import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  activateOrganizationPlan,
  createOrganizationPlan,
  deactivateSupersededOrganizationPlans,
  getActiveOrganizationPlan
} from '@cio/db/queries/organization';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import type { TOrganizationPlan } from '@cio/db/types';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('organization plan switch (database)', () => {
  let orgId: string;
  let earlyAdopterSubscriptionId: string;
  let growthSubscriptionId: string;

  async function readPlans(): Promise<Record<string, TOrganizationPlan>> {
    const plans = await db.select().from(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));

    return Object.fromEntries(plans.map((plan) => [plan.subscriptionId, plan]));
  }

  async function createPlan(
    planName: 'BASIC' | 'EARLY_ADOPTER' | 'GROWTH',
    subscriptionId: string,
    provider: string | null = 'polar'
  ) {
    await createOrganizationPlan({
      orgId,
      planName,
      subscriptionId,
      isActive: true,
      provider,
      payload: { id: subscriptionId, status: 'active' }
    });
  }

  async function switchToGrowth() {
    await db.transaction(async (tx) => {
      await createOrganizationPlan(
        {
          orgId,
          planName: 'GROWTH',
          subscriptionId: growthSubscriptionId,
          isActive: true,
          provider: 'polar',
          payload: { id: growthSubscriptionId, status: 'active' }
        },
        tx
      );
      await deactivateSupersededOrganizationPlans(orgId, growthSubscriptionId, tx);
    });
  }

  beforeEach(async () => {
    orgId = randomUUID();
    earlyAdopterSubscriptionId = `sub_${randomUUID()}`;
    growthSubscriptionId = `sub_${randomUUID()}`;
    await db.insert(schema.organization).values({ id: orgId, name: `Plan switch ${orgId.slice(0, 8)}` });
  });

  afterEach(async () => {
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
  });

  it('leaves only the new plan active when an Early Adopter org buys Growth', async () => {
    await createPlan('EARLY_ADOPTER', earlyAdopterSubscriptionId);

    await switchToGrowth();

    const plans = await readPlans();

    expect(plans[growthSubscriptionId].isActive).toBe(true);
    expect(plans[earlyAdopterSubscriptionId].isActive).toBe(false);
    expect(plans[earlyAdopterSubscriptionId].deactivatedAt).not.toBeNull();
  });

  it('does not let a renewal of the replaced subscription reactivate it', async () => {
    await createPlan('EARLY_ADOPTER', earlyAdopterSubscriptionId);
    await switchToGrowth();

    const renewed = await activateOrganizationPlan(earlyAdopterSubscriptionId, {
      id: earlyAdopterSubscriptionId,
      status: 'active'
    });

    const plans = await readPlans();

    expect(renewed?.isActive).toBe(false);
    expect(plans[earlyAdopterSubscriptionId].isActive).toBe(false);
    expect(plans[growthSubscriptionId].isActive).toBe(true);
  });

  it('never deactivates a newer plan when an older subscription is activated', async () => {
    await createPlan('EARLY_ADOPTER', earlyAdopterSubscriptionId);
    await createPlan('GROWTH', growthSubscriptionId);

    const deactivated = await deactivateSupersededOrganizationPlans(orgId, earlyAdopterSubscriptionId);

    expect(deactivated).toEqual([]);
    expect((await readPlans())[growthSubscriptionId].isActive).toBe(true);
  });

  it('deactivates a plan row from another provider once a Polar plan activates', async () => {
    const manualSubscriptionId = `manual_${randomUUID()}`;
    await createPlan('EARLY_ADOPTER', manualSubscriptionId, 'lmz');

    await switchToGrowth();

    expect((await readPlans())[manualSubscriptionId].isActive).toBe(false);
  });

  it('leaves exactly one active plan when a legacy script row and a Polar plan overlap', async () => {
    const legacySubscriptionId = `script_${randomUUID()}`;
    await createPlan('BASIC', legacySubscriptionId, null);

    await createPlan('GROWTH', growthSubscriptionId);
    await deactivateSupersededOrganizationPlans(orgId, growthSubscriptionId);

    const plans = Object.values(await readPlans());
    const active = plans.filter((plan) => plan.isActive === true);

    expect(active).toHaveLength(1);
    expect(active[0]?.subscriptionId).toBe(growthSubscriptionId);

    const lookedUp = await getActiveOrganizationPlan(orgId);

    expect(lookedUp?.subscriptionId).toBe(growthSubscriptionId);
    expect(lookedUp?.planName).toBe('GROWTH');
  });

  it('switches the plan name when Polar changes the product on the same subscription', async () => {
    await createPlan('EARLY_ADOPTER', earlyAdopterSubscriptionId);

    await activateOrganizationPlan(
      earlyAdopterSubscriptionId,
      { id: earlyAdopterSubscriptionId, status: 'active' },
      'GROWTH'
    );

    const plan = (await readPlans())[earlyAdopterSubscriptionId];

    expect(plan.planName).toBe('GROWTH');
    expect(plan.isActive).toBe(true);
  });

  it('keeps the plan name when activation does not name a plan', async () => {
    await createPlan('EARLY_ADOPTER', earlyAdopterSubscriptionId);

    await activateOrganizationPlan(earlyAdopterSubscriptionId, { id: earlyAdopterSubscriptionId, status: 'active' });

    expect((await readPlans())[earlyAdopterSubscriptionId].planName).toBe('EARLY_ADOPTER');
  });
});
