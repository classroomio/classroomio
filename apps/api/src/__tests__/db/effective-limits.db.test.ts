import { randomUUID } from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { syncOrganizationAddon } from '@api/services/organization/addon';
import { createOrganizationForAccount, getAccountOrganizationLimits } from '@api/services/account/organizations';
import { assertTeamMemberCapacityOrThrow } from '@api/services/organization/team-limit';
import { getOrganizationUsageLimits } from '@api/services/organization/usage-limits';
import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { checkStudentCapacity } from '@cio/core/services/organization/student-capacity';
import { db } from '@cio/db/drizzle';
import { insertOrgEntitlementOverride } from '@cio/db/queries/limits';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('effective limits (database)', () => {
  let parentId: string;
  let childId: string;
  let ownerId: string;

  async function setPlan(planName: 'BASIC' | 'STARTER' | 'GROWTH' | 'SCALE') {
    await db.insert(schema.organizationPlan).values({ orgId: parentId, planName, isActive: true });
  }

  async function addStudents(orgId: string, howMany: number) {
    const rows = Array.from({ length: howMany }, () => ({
      organizationId: orgId,
      email: `${randomUUID()}@example.com`,
      roleId: ROLE.STUDENT,
      verified: true
    }));
    await db.insert(schema.organizationmember).values(rows);
  }

  function addonEvent(status: string, seats: number | null = null) {
    return {
      orgId: childId,
      subscriptionId: `sub-${parentId}`,
      productId: 'product-extra-org',
      productMetadata: { feature: 'academies', amount: '1' },
      seats,
      status,
      currentPeriodEnd: null,
      payload: {}
    };
  }

  beforeEach(async () => {
    parentId = randomUUID();
    childId = randomUUID();
    ownerId = randomUUID();
    await db
      .insert(schema.organization)
      .values({ id: parentId, name: 'Parent', siteName: `parent-${parentId.slice(0, 8)}` });
    await db.insert(schema.organization).values({
      id: childId,
      name: 'Child',
      siteName: `child-${childId.slice(0, 8)}`,
      parentOrganizationId: parentId
    });
    await db.insert(schema.user).values({ id: ownerId, name: 'Owner', email: `${ownerId}@example.com` });
    await db.insert(schema.profile).values({
      id: ownerId,
      fullname: 'Owner',
      username: `owner-${ownerId.slice(0, 8)}`,
      email: `${ownerId}@example.com`
    });
  });

  afterEach(async () => {
    const ids = [parentId, childId];
    await db.delete(schema.organizationAddon).where(inArray(schema.organizationAddon.orgId, ids));
    await db.delete(schema.orgEntitlementOverride).where(inArray(schema.orgEntitlementOverride.orgId, ids));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, ids));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, ids));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, parentId));
    await db.delete(schema.profile).where(eq(schema.profile.id, ownerId));
    await db.delete(schema.user).where(eq(schema.user.id, ownerId));
  });

  it('pools learners across the parent and its academies against the parent plan', async () => {
    await setPlan('BASIC');
    await addStudents(parentId, 10);
    await addStudents(childId, 10);

    await expect(checkStudentCapacity(childId, 1)).rejects.toThrow(/20-student limit/);

    const usage = await getOrganizationUsageLimits({ id: childId });

    expect(usage.students).toEqual({ used: 20, limit: 20 });
  });

  it('blocks only new learners over the limit and frees the seat when a learner is archived or removed', async () => {
    await setPlan('BASIC');
    await addStudents(parentId, 20);

    await expect(checkStudentCapacity(parentId, 1)).rejects.toThrow(/20-student limit/);

    const [first, second] = await db
      .select({ id: schema.organizationmember.id })
      .from(schema.organizationmember)
      .where(eq(schema.organizationmember.organizationId, parentId))
      .limit(2);

    await db
      .update(schema.organizationmember)
      .set({ status: 'ARCHIVED' })
      .where(eq(schema.organizationmember.id, first!.id));

    await expect(checkStudentCapacity(parentId, 1)).resolves.toMatchObject({ currentCount: 19, newCount: 20 });
    await expect(checkStudentCapacity(parentId, 2)).rejects.toThrow(/20-student limit/);

    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.id, second!.id));

    await expect(checkStudentCapacity(parentId, 2)).resolves.toMatchObject({ currentCount: 18, newCount: 20 });
  });

  it('counts a person on the team of two academies as one seat', async () => {
    await setPlan('STARTER');
    const email = `${ownerId}@example.com`;
    await db.insert(schema.organizationmember).values([
      { organizationId: parentId, profileId: ownerId, email, roleId: ROLE.ADMIN, verified: true },
      { organizationId: childId, profileId: ownerId, email, roleId: ROLE.ADMIN, verified: true }
    ]);

    const usage = await getOrganizationUsageLimits({ id: parentId });

    expect(usage.teamMembers.used).toBe(1);
    await expect(assertTeamMemberCapacityOrThrow(parentId, 1)).resolves.toBeUndefined();
    await expect(assertTeamMemberCapacityOrThrow(parentId, 2)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('raises the academy limit while an extra-organization add-on is active and drops it when it ends', async () => {
    await setPlan('GROWTH');
    await db.insert(schema.organization).values({
      id: randomUUID(),
      name: 'Third',
      siteName: `third-${parentId.slice(0, 8)}`,
      parentOrganizationId: parentId
    });

    expect((await getAccountOrganizationLimits(parentId)).canCreate).toBe(false);

    await syncOrganizationAddon(addonEvent('active', 2));

    const withAddon = await getAccountOrganizationLimits(parentId);
    expect(withAddon.allowance).toBe(5);
    expect(withAddon.canCreate).toBe(true);

    await syncOrganizationAddon(addonEvent('canceled', 2));

    const afterEnd = await getAccountOrganizationLimits(parentId);
    expect(afterEnd.allowance).toBe(3);
    expect(afterEnd.canCreate).toBe(false);
    await expect(
      createOrganizationForAccount(parentId, ownerId, { name: 'Fourth', siteName: `fourth-${parentId.slice(0, 8)}` })
    ).rejects.toMatchObject({ statusCode: 409 });

    await db.delete(schema.organization).where(eq(schema.organization.siteName, `third-${parentId.slice(0, 8)}`));
  });

  it('sums two extra-organization subscriptions bought one after the other', async () => {
    await setPlan('GROWTH');

    await syncOrganizationAddon(addonEvent('active', 1));
    await syncOrganizationAddon({ ...addonEvent('active', 1), subscriptionId: `sub-second-${parentId}` });

    expect((await getAccountOrganizationLimits(parentId)).allowance).toBe(5);

    await syncOrganizationAddon({ ...addonEvent('canceled', 1), subscriptionId: `sub-second-${parentId}` });

    expect((await getAccountOrganizationLimits(parentId)).allowance).toBe(4);
  });

  it('adds an unexpired override to the plan limit and ignores an expired one', async () => {
    await setPlan('BASIC');
    await insertOrgEntitlementOverride({
      orgId: parentId,
      limitKey: 'students',
      amount: 100,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      note: 'pilot'
    });
    await insertOrgEntitlementOverride({
      orgId: parentId,
      limitKey: 'students',
      amount: 1000,
      expiresAt: new Date(Date.now() - 86_400_000).toISOString(),
      note: 'ended'
    });

    const effective = await getEffectiveOrgLimits(childId);

    expect(effective.limits.students).toMatchObject({ planLimit: 20, overrideAmount: 100, limit: 120 });
  });

  it('counts an override without an expiry only while the account has an active paid plan', async () => {
    await setPlan('BASIC');
    await insertOrgEntitlementOverride({
      orgId: parentId,
      limitKey: 'storageBytes',
      amount: 1000,
      expiresAt: null,
      note: 'storage deal'
    });

    const onFree = await getEffectiveOrgLimits(childId);

    expect(onFree.limits.storageBytes).toMatchObject({ overrideAmount: 0 });

    await db
      .update(schema.organizationPlan)
      .set({ isActive: false })
      .where(eq(schema.organizationPlan.orgId, parentId));
    await setPlan('STARTER');

    const onStarter = await getEffectiveOrgLimits(childId);

    expect(onStarter.limits.storageBytes).toMatchObject({ overrideAmount: 1000 });
  });

  it('refuses a second add-on subscription id that belongs to another account', async () => {
    await syncOrganizationAddon(addonEvent('active'));

    await expect(syncOrganizationAddon({ ...addonEvent('active'), orgId: randomUUID() })).rejects.toBeDefined();
  });
});
