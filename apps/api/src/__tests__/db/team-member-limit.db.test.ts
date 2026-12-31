import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { assertTeamMemberCapacityOrThrow } from '@api/services/organization/team-limit';
import { countAccountTeamSeats } from '@cio/db/queries/limits';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

type TeamPlan = 'BASIC' | 'STARTER' | 'GROWTH' | 'EARLY_ADOPTER';

describe.skipIf(!shouldRun)('team member limit (database)', () => {
  let orgId: string;
  let inviterId: string;

  async function setPlan(planName: TeamPlan) {
    await db.insert(schema.organizationPlan).values({ orgId, planName, isActive: true, provider: 'polar' });
  }

  async function addMember(roleId: number, status: 'ACTIVE' | 'ARCHIVED' = 'ACTIVE') {
    await db.insert(schema.organizationmember).values({
      organizationId: orgId,
      roleId,
      email: `member-${randomUUID()}@example.com`,
      status
    });
  }

  async function addPendingInvite(roleId: number, email = `invite-${randomUUID()}@example.com`) {
    await db.insert(schema.organizationInvite).values({
      organizationId: orgId,
      roleId,
      email,
      tokenHash: randomUUID(),
      createdByProfileId: inviterId,
      expiresAt: new Date(Date.now() + ONE_WEEK_MS).toISOString()
    });
  }

  /** Mirrors an invite service: check capacity, take a moment, then add the tutor, all in one transaction. */
  function inviteTutorConcurrently() {
    return db.transaction(async (tx) => {
      await assertTeamMemberCapacityOrThrow(orgId, 1, tx);
      await tx.execute(sql`select pg_sleep(0.2)`);
      await tx.insert(schema.organizationmember).values({
        organizationId: orgId,
        roleId: ROLE.TUTOR,
        email: `tutor-${randomUUID()}@example.com`,
        status: 'ACTIVE'
      });
    });
  }

  beforeEach(async () => {
    orgId = randomUUID();
    inviterId = randomUUID();
    await db.insert(schema.organization).values({ id: orgId, name: `Team limit ${orgId.slice(0, 8)}` });
    await db.insert(schema.user).values({ id: inviterId, name: 'Team Limit Admin', email: `${inviterId}@example.com` });
    await db.insert(schema.profile).values({
      id: inviterId,
      fullname: 'Team Limit Admin',
      username: `team-limit-${inviterId.slice(0, 8)}`,
      email: `${inviterId}@example.com`
    });
  });

  afterEach(async () => {
    await db.delete(schema.organizationInvite).where(eq(schema.organizationInvite.organizationId, orgId));
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(eq(schema.profile.id, inviterId));
    await db.delete(schema.user).where(eq(schema.user.id, inviterId));
  });

  it('lets only one of two concurrent invites take the last Starter seat', async () => {
    await setPlan('STARTER');
    await addMember(ROLE.ADMIN);

    const results = await Promise.allSettled([inviteTutorConcurrently(), inviteTutorConcurrently()]);
    const rejected = results.filter((result) => result.status === 'rejected');

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ statusCode: 403 });
    expect(await countAccountTeamSeats([orgId], {})).toBe(2);
  });

  it('counts admins and tutors together, in any mix', async () => {
    await setPlan('GROWTH');
    await addMember(ROLE.ADMIN);
    await addMember(ROLE.ADMIN);
    await addMember(ROLE.TUTOR);
    await addMember(ROLE.TUTOR);

    await expect(assertTeamMemberCapacityOrThrow(orgId, 1)).resolves.toBeUndefined();
    await expect(assertTeamMemberCapacityOrThrow(orgId, 2)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('counts pending team invites against the limit', async () => {
    await setPlan('STARTER');
    await addMember(ROLE.ADMIN);
    await addPendingInvite(ROLE.TUTOR);

    await expect(assertTeamMemberCapacityOrThrow(orgId, 1)).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assertTeamMemberCapacityOrThrow(orgId, 1, db, { includePendingInvites: false })
    ).resolves.toBeUndefined();
  });

  it('ignores students, archived members and student invites', async () => {
    await setPlan('STARTER');
    await addMember(ROLE.ADMIN);
    await addMember(ROLE.STUDENT);
    await addMember(ROLE.TUTOR, 'ARCHIVED');
    await addPendingInvite(ROLE.STUDENT);

    await expect(assertTeamMemberCapacityOrThrow(orgId, 1)).resolves.toBeUndefined();
  });

  it('never removes anyone from an org already over its limit, only blocks new additions', async () => {
    await setPlan('STARTER');
    await addMember(ROLE.ADMIN);
    await addMember(ROLE.TUTOR);
    await addMember(ROLE.TUTOR);

    await expect(assertTeamMemberCapacityOrThrow(orgId, 1)).rejects.toMatchObject({ statusCode: 403 });
    expect(await countAccountTeamSeats([orgId], {})).toBe(3);
  });

  it('blocks team invites on the free plan', async () => {
    await setPlan('BASIC');
    await addMember(ROLE.ADMIN);

    await expect(assertTeamMemberCapacityOrThrow(orgId, 1)).rejects.toMatchObject({
      statusCode: 403,
      message: 'Team members require a paid plan'
    });
  });

  it('keeps Early Adopter team members unlimited', async () => {
    await setPlan('EARLY_ADOPTER');
    for (let index = 0; index < 20; index += 1) await addMember(ROLE.TUTOR);

    await expect(assertTeamMemberCapacityOrThrow(orgId, 50)).resolves.toBeUndefined();
  });
});
