import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/core/services/learning-path/template-email', () => ({
  enqueueWorkerTemplateEmail: async () => true
}));

import { reconcileAccountAcademyLocks } from '@api/services/account/grace';
import { db } from '@cio/db/drizzle';
import { countAccountStudents, countAccountTeamSeats, listAccountOrgIdsFor } from '@cio/db/queries/limits';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('account pooling and academy student lock (database)', () => {
  let rootId: string;
  let childIds: string[];

  async function addOrg(parentOrganizationId: string | null, createdAt: string) {
    const id = randomUUID();
    await db.insert(schema.organization).values({
      id,
      name: `Org ${id.slice(0, 8)}`,
      siteName: `org-${id.slice(0, 8)}`,
      parentOrganizationId,
      createdAt
    });

    return id;
  }

  async function addMember(orgId: string, email: string, roleId: number) {
    await db.insert(schema.organizationmember).values({ organizationId: orgId, email, roleId, verified: true });
  }

  beforeEach(async () => {
    rootId = await addOrg(null, '2026-01-01T00:00:00Z');
    childIds = [
      await addOrg(rootId, '2026-02-01T00:00:00Z'),
      await addOrg(rootId, '2026-03-01T00:00:00Z'),
      await addOrg(rootId, '2026-04-01T00:00:00Z')
    ];
    await db.insert(schema.organizationPlan).values({ orgId: rootId, planName: 'GROWTH', isActive: true });
  });

  afterEach(async () => {
    const orgIds = [rootId, ...childIds];
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, orgIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, childIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [rootId]));
  });

  it('counts a team member once however many academies of the account they belong to', async () => {
    await addMember(rootId, 'ada@example.com', ROLE.ADMIN);
    await addMember(childIds[0], 'ADA@example.com', ROLE.TUTOR);
    await addMember(childIds[1], 'ada@example.com', ROLE.TUTOR);
    await addMember(childIds[1], 'bola@example.com', ROLE.TUTOR);

    const orgIds = await listAccountOrgIdsFor(childIds[2]);

    expect(orgIds).toHaveLength(4);
    expect(await countAccountTeamSeats(orgIds)).toBe(2);
  });

  it('pools learner seats across the parent and every child', async () => {
    await addMember(rootId, 'one@example.com', ROLE.STUDENT);
    await addMember(childIds[0], 'two@example.com', ROLE.STUDENT);
    await addMember(childIds[2], 'three@example.com', ROLE.STUDENT);

    expect(await countAccountStudents(await listAccountOrgIdsFor(rootId))).toBe(3);
  });

  it('locks the newest excess child on a downgrade, keeps the date, and clears it after an upgrade', async () => {
    await addMember(rootId, 'ada@example.com', ROLE.ADMIN);
    await db
      .update(schema.organizationPlan)
      .set({ planName: 'STARTER' })
      .where(eq(schema.organizationPlan.orgId, rootId));

    const first = await reconcileAccountAcademyLocks(rootId, new Date('2026-12-13T00:00:00Z'));
    const second = await reconcileAccountAcademyLocks(rootId, new Date('2026-12-20T00:00:00Z'));

    expect(first.lockedAcademyIds).toEqual([childIds[2], childIds[1], childIds[0]]);
    expect(second.newlyLockedAcademyIds).toEqual([]);

    await db
      .update(schema.organizationPlan)
      .set({ planName: 'SCALE' })
      .where(eq(schema.organizationPlan.orgId, rootId));
    const third = await reconcileAccountAcademyLocks(rootId);

    expect(third.clearedAcademyIds).toHaveLength(3);
  });
});
