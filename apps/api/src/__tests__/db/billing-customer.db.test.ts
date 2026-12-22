import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getOrganizationByProfileId } from '@cio/db/queries/organization';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('billing customer on an organization plan (database)', () => {
  let orgId: string;
  let adminId: string;

  async function readCustomerId() {
    const [organization] = await getOrganizationByProfileId(adminId);

    return organization?.plans?.find((plan) => plan.isActive)?.customerId ?? null;
  }

  beforeEach(async () => {
    orgId = randomUUID();
    adminId = randomUUID();
    await db.insert(schema.organization).values({ id: orgId, name: 'Billing', siteName: `bill-${orgId.slice(0, 8)}` });
    await db.insert(schema.user).values({ id: adminId, name: 'Admin', email: `${adminId}@bill.test` });
    await db.insert(schema.profile).values({
      id: adminId,
      fullname: 'Admin',
      username: `bill-${adminId.slice(0, 8)}`,
      email: `${adminId}@bill.test`
    });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true });
  });

  afterEach(async () => {
    await db.delete(schema.organizationAddon).where(eq(schema.organizationAddon.orgId, orgId));
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, [adminId]));
    await db.delete(schema.user).where(inArray(schema.user.id, [adminId]));
  });

  it("uses the plan subscription's Polar customer", async () => {
    await db
      .insert(schema.organizationPlan)
      .values({ orgId, planName: 'GROWTH', isActive: true, provider: 'polar', payload: { customerId: 'cus_plan' } });
    await db.insert(schema.organizationAddon).values({
      orgId,
      subscriptionId: `sub-${orgId}`,
      productId: 'product-extra-storage',
      limitKey: 'storageBytes',
      amountPerUnit: 1,
      payload: { customerId: 'cus_addon' }
    });

    expect(await readCustomerId()).toBe('cus_plan');
  });

  it("falls back to an add-on's Polar customer on a plan granted by hand", async () => {
    await db.insert(schema.organizationPlan).values({ orgId, planName: 'GROWTH', isActive: true });
    await db.insert(schema.organizationAddon).values({
      orgId,
      subscriptionId: `sub-${orgId}`,
      productId: 'product-extra-storage',
      limitKey: 'storageBytes',
      amountPerUnit: 1,
      payload: { customer_id: 'cus_addon' }
    });

    expect(await readCustomerId()).toBe('cus_addon');
  });

  it('has no customer on a plan granted by hand without add-ons', async () => {
    await db.insert(schema.organizationPlan).values({ orgId, planName: 'GROWTH', isActive: true });

    expect(await readCustomerId()).toBeNull();
  });
});
