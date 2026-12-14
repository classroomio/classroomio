import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('promoteStudentGroupMembers (database)', () => {
  const suffix = Date.now();
  const groupIds: string[] = [];
  const userIds: string[] = [];

  let organizationId = '';

  async function createProfile(label: string) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    const email = `${label}-${suffix}@promote.test`;
    const [user] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: label, username: `${label}-${suffix}`, email });

    userIds.push(user.id);

    return user.id;
  }

  async function createGroup(label: string) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    const [group] = await db
      .insert(schema.group)
      .values({ name: `${label}-${suffix}`, organizationId })
      .returning({ id: schema.group.id });

    groupIds.push(group.id);

    return group.id;
  }

  async function addRow(groupId: string, profileId: string, roleId: number) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    await db.insert(schema.groupmember).values({ groupId, profileId, roleId });
  }

  async function roleOf(groupId: string, profileId: string) {
    const { getGroupMemberByGroupAndProfile } = await import('@cio/db/queries/group');
    const member = await getGroupMemberByGroupAndProfile(groupId, profileId);

    return member ? Number(member.roleId) : null;
  }

  beforeAll(async () => {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    const { createOrganization } = await import('@db/queries/organization');

    const organization = await createOrganization({ name: `promote-${suffix}` });
    organizationId = organization.id;
  });

  afterAll(async () => {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    if (groupIds.length > 0) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (userIds.length > 0) {
      await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
      await db.delete(schema.user).where(inArray(schema.user.id, userIds));
    }
    if (organizationId) {
      await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    }
  });

  it('raises student rows to the staff role and never lowers an admin row', async () => {
    const { promoteStudentGroupMembers } = await import('@cio/db/queries/group');
    const studentGroupId = await createGroup('student-course');
    const adminGroupId = await createGroup('admin-course');
    const otherGroupId = await createGroup('other-course');
    const tutorId = await createProfile('promoted-tutor');
    const bystanderId = await createProfile('bystander');

    await addRow(studentGroupId, tutorId, ROLE.STUDENT);
    await addRow(adminGroupId, tutorId, ROLE.ADMIN);
    await addRow(otherGroupId, tutorId, ROLE.STUDENT);
    await addRow(studentGroupId, bystanderId, ROLE.STUDENT);

    const promoted = await promoteStudentGroupMembers([studentGroupId, adminGroupId], [tutorId], ROLE.TUTOR);

    expect(promoted).toBe(1);
    expect(await roleOf(studentGroupId, tutorId)).toBe(ROLE.TUTOR);
    expect(await roleOf(adminGroupId, tutorId)).toBe(ROLE.ADMIN);
    expect(await roleOf(otherGroupId, tutorId)).toBe(ROLE.STUDENT);
    expect(await roleOf(studentGroupId, bystanderId)).toBe(ROLE.STUDENT);
  });

  it('changes nothing when no group or profile is given', async () => {
    const { promoteStudentGroupMembers } = await import('@cio/db/queries/group');

    expect(await promoteStudentGroupMembers([], ['any-profile'], ROLE.TUTOR)).toBe(0);
    expect(await promoteStudentGroupMembers(groupIds, [], ROLE.TUTOR)).toBe(0);
  });
});
