import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bindProfileToOrgEmail } from '@cio/core/services/organization/identity-binding';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('learner seats when joining another organization of the account (database)', () => {
  let parentId: string;
  let childId: string;
  let profileIds: string[];

  async function createProfile(): Promise<{ id: string; email: string }> {
    const id = randomUUID();
    const email = `${id}@seat.test`;
    await db.insert(schema.user).values({ id, name: 'Learner', email, emailVerified: true });
    await db.insert(schema.profile).values({ id, fullname: 'Learner', username: `seat-${id.slice(0, 8)}`, email });
    profileIds.push(id);

    return { id, email };
  }

  function joinChild(profile: { id: string; email: string }) {
    return db.transaction((tx) =>
      bindProfileToOrgEmail(tx, {
        orgId: childId,
        profileId: profile.id,
        email: profile.email,
        trigger: 'join-academy',
        identityProven: true,
        roleForNewMember: ROLE.STUDENT
      })
    );
  }

  beforeEach(async () => {
    parentId = randomUUID();
    childId = randomUUID();
    profileIds = [];
    await db.insert(schema.role).values({ id: ROLE.STUDENT, type: 'STUDENT' }).onConflictDoNothing();
    await db
      .insert(schema.organization)
      .values({ id: parentId, name: 'Parent', siteName: `seat-parent-${parentId.slice(0, 8)}` });
    await db.insert(schema.organization).values({
      id: childId,
      name: 'Child',
      siteName: `seat-child-${childId.slice(0, 8)}`,
      parentOrganizationId: parentId
    });
    await db.insert(schema.organizationPlan).values({ orgId: parentId, planName: 'BASIC', isActive: true });
    await db.insert(schema.organizationmember).values(
      Array.from({ length: 19 }, () => ({
        organizationId: parentId,
        email: `${randomUUID()}@seat.test`,
        roleId: ROLE.STUDENT,
        verified: false
      }))
    );
  });

  afterEach(async () => {
    const ids = [parentId, childId];
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, ids));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, ids));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, parentId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('lets a learner of the parent join an academy when the account is at its limit', async () => {
    const learner = await createProfile();
    await db.insert(schema.organizationmember).values({
      organizationId: parentId,
      profileId: learner.id,
      email: learner.email,
      roleId: ROLE.STUDENT,
      verified: true
    });

    const result = await joinChild(learner);

    expect(result.member.organizationId).toBe(childId);
    expect(Number(result.member.roleId)).toBe(ROLE.STUDENT);
  });

  it('lets a person whose pending parent invite is counted join an academy at the limit', async () => {
    const invitee = await createProfile();
    await db.insert(schema.organizationmember).values({
      organizationId: parentId,
      email: invitee.email,
      roleId: ROLE.STUDENT,
      verified: false
    });

    await expect(joinChild(invitee)).resolves.toMatchObject({ member: { organizationId: childId } });
  });

  it('blocks a person new to the account when it is at its limit', async () => {
    await db.insert(schema.organizationmember).values({
      organizationId: parentId,
      email: `${randomUUID()}@seat.test`,
      roleId: ROLE.STUDENT,
      verified: false
    });
    const newcomer = await createProfile();

    await expect(joinChild(newcomer)).rejects.toMatchObject({ statusCode: 403, code: 'UPGRADE_REQUIRED' });
  });
});
