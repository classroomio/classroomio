import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNotNull, or } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/core/services/learning-path/template-email', () => ({
  enqueueWorkerTemplateEmail: async () => true
}));

import { createOrganizationForAccount, getAccountOrganizationLimits } from '@api/services/account/organizations';
import { reconcileAccountAcademyLocks } from '@api/services/account/grace';
import { countOrganizationsForAccount } from '@cio/db/queries/account';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type AcademyPlan = 'BASIC' | 'EARLY_ADOPTER' | 'STARTER' | 'GROWTH' | 'SCALE' | 'ENTERPRISE';

describe.skipIf(!shouldRun)('academy limit per plan (database)', () => {
  let primaryId: string;
  let ownerId: string;

  async function setPlan(planName: AcademyPlan) {
    await db.insert(schema.organizationPlan).values({ orgId: primaryId, planName, isActive: true });
  }

  async function addSecondaryAcademies(howMany: number) {
    for (let index = 0; index < howMany; index += 1) {
      const id = randomUUID();
      await db.insert(schema.organization).values({
        id,
        name: `Secondary ${id.slice(0, 8)}`,
        siteName: `secondary-${id.slice(0, 8)}`,
        parentOrganizationId: primaryId
      });
    }
  }

  function newAcademyInput() {
    const suffix = randomUUID().slice(0, 8);

    return { name: `Academy ${suffix}`, siteName: `academy-${suffix}` };
  }

  beforeEach(async () => {
    primaryId = randomUUID();
    ownerId = randomUUID();
    await db.insert(schema.organization).values({
      id: primaryId,
      name: `Primary ${primaryId.slice(0, 8)}`,
      siteName: `primary-${primaryId.slice(0, 8)}`
    });
    await db.insert(schema.user).values({ id: ownerId, name: 'Academy Owner', email: `${ownerId}@example.com` });
    await db.insert(schema.profile).values({
      id: ownerId,
      fullname: 'Academy Owner',
      username: `academy-${ownerId.slice(0, 8)}`,
      email: `${ownerId}@example.com`
    });
    await db.insert(schema.organizationmember).values({
      organizationId: primaryId,
      profileId: ownerId,
      email: `${ownerId}@example.com`,
      roleId: ROLE.ADMIN,
      verified: true
    });
  });

  afterEach(async () => {
    const academies = await db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(or(eq(schema.organization.id, primaryId), eq(schema.organization.parentOrganizationId, primaryId)));
    const academyIds = academies.map((academy) => academy.id);

    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, academyIds));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, academyIds));
    await db.delete(schema.organization).where(eq(schema.organization.parentOrganizationId, primaryId));
    await db.delete(schema.organization).where(eq(schema.organization.id, primaryId));
    await db.delete(schema.profile).where(eq(schema.profile.id, ownerId));
    await db.delete(schema.user).where(eq(schema.user.id, ownerId));
  });

  it('counts the primary academy and every secondary one', async () => {
    await addSecondaryAcademies(2);

    expect(await countOrganizationsForAccount(primaryId)).toBe(3);
  });

  it.each([
    ['BASIC', 1],
    ['EARLY_ADOPTER', 1],
    ['STARTER', 1],
    ['GROWTH', 3],
    ['SCALE', 5]
  ] as const)('%s allows %i academies in total', async (planName, allowance) => {
    await setPlan(planName);

    const limits = await getAccountOrganizationLimits(primaryId);

    expect(limits).toMatchObject({ planName, used: 1, allowance });
    expect(limits.requiresUpgrade).toBe(allowance === 1);
    expect(limits.canCreate).toBe(allowance > 1);
  });

  it('gives Enterprise unlimited academies', async () => {
    await setPlan('ENTERPRISE');
    await addSecondaryAcademies(6);

    const limits = await getAccountOrganizationLimits(primaryId);

    expect(limits.allowance).toBe(Number.POSITIVE_INFINITY);
    expect(limits.canCreate).toBe(true);
  });

  it('tells single-academy plans to upgrade before creating another academy', async () => {
    await setPlan('STARTER');

    await expect(createOrganizationForAccount(primaryId, ownerId, newAcademyInput())).rejects.toMatchObject({
      statusCode: 402
    });
    expect(await countOrganizationsForAccount(primaryId)).toBe(1);
  });

  it('lets Growth create up to its third academy and then stops', async () => {
    await setPlan('GROWTH');
    await addSecondaryAcademies(1);

    await expect(createOrganizationForAccount(primaryId, ownerId, newAcademyInput())).resolves.toMatchObject({
      isPrimary: false,
      parentOrganizationId: primaryId
    });
    expect(await countOrganizationsForAccount(primaryId)).toBe(3);

    await expect(createOrganizationForAccount(primaryId, ownerId, newAcademyInput())).rejects.toMatchObject({
      statusCode: 409
    });
    expect(await countOrganizationsForAccount(primaryId)).toBe(3);
  });

  it('lets only one of two concurrent requests take the last Growth academy', async () => {
    await setPlan('GROWTH');
    await addSecondaryAcademies(1);

    const results = await Promise.allSettled([
      createOrganizationForAccount(primaryId, ownerId, newAcademyInput()),
      createOrganizationForAccount(primaryId, ownerId, newAcademyInput())
    ]);
    const rejected = results.filter((result) => result.status === 'rejected');

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409 });
    expect(await countOrganizationsForAccount(primaryId)).toBe(3);
  });

  it('rejects a site name that is already taken', async () => {
    await setPlan('GROWTH');
    const input = newAcademyInput();
    await createOrganizationForAccount(primaryId, ownerId, input);

    await expect(createOrganizationForAccount(primaryId, ownerId, input)).rejects.toMatchObject({ statusCode: 409 });
    expect(await countOrganizationsForAccount(primaryId)).toBe(2);
  });

  it('stops Scale at five academies', async () => {
    await setPlan('SCALE');
    await addSecondaryAcademies(4);

    await expect(createOrganizationForAccount(primaryId, ownerId, newAcademyInput())).rejects.toMatchObject({
      statusCode: 409
    });
  });

  it.each([
    ['GROWTH', 3, 1],
    ['GROWTH', 2, 0],
    ['SCALE', 4, 0],
    ['ENTERPRISE', 10, 0]
  ] as const)(
    'locks the newest excess academies for students on %s with %i secondary academies: %i locked',
    async (planName, secondaryAcademies, expectedLocked) => {
      await setPlan(planName);
      await addSecondaryAcademies(secondaryAcademies);

      const result = await reconcileAccountAcademyLocks(primaryId);

      expect(result.lockedAcademyIds).toHaveLength(expectedLocked);

      const storedLocks = await db
        .select({ id: schema.organization.id })
        .from(schema.organization)
        .where(
          and(eq(schema.organization.parentOrganizationId, primaryId), isNotNull(schema.organization.studentLockAt))
        );

      expect(storedLocks).toHaveLength(expectedLocked);
    }
  );
});
