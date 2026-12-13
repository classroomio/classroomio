import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ROLE } from '@cio/utils/constants';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getPaginatedCohortPeople } from '@cio/db/queries/cohort';
import { getPaginatedCourseMembers } from '@cio/db/queries/course';
import { getOrgStudentLoginsByDayOfWeek, getUserLoginStreak } from '@cio/db/queries/dash';
import { getOrganizationAudience, getOrganizationAudienceMember } from '@cio/db/queries/organization';
import { getLastLogin, getLastSeenForUserIds } from '@cio/db/queries/student-progress';
import { recordOrgMemberLogin } from '@cio/db/queries/tracking';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('org-scoped login activity (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgAId = randomUUID();
  const orgBId = randomUUID();
  const learnerId = randomUUID();
  const outsiderId = randomUUID();
  let courseAId = '';
  let cohortAId = '';

  async function createUser(id: string, label: string) {
    const email = `${label}-${suffix}@login-scope.test`;
    await db.insert(schema.user).values({ id, name: label, email, emailVerified: true });
    await db.insert(schema.profile).values({ id, fullname: label, username: `${label}-${suffix}`, email });
  }

  async function loginRows(profileId: string) {
    return db
      .select({ organizationId: schema.analyticsLoginEvents.organizationId })
      .from(schema.analyticsLoginEvents)
      .where(eq(schema.analyticsLoginEvents.userId, profileId));
  }

  async function memberLastActiveAt(organizationId: string) {
    const [member] = await db
      .select({ lastActiveAt: schema.organizationmember.lastActiveAt })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.profileId, learnerId)
        )
      );

    return member?.lastActiveAt ?? null;
  }

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.organization).values([
      { id: orgAId, name: `Login scope A ${suffix}`, siteName: `login-scope-a-${suffix}` },
      { id: orgBId, name: `Login scope B ${suffix}`, siteName: `login-scope-b-${suffix}` }
    ]);
    await createUser(learnerId, 'learner');
    await createUser(outsiderId, 'outsider');

    for (const organizationId of [orgAId, orgBId]) {
      await db.insert(schema.organizationmember).values({
        organizationId,
        profileId: learnerId,
        roleId: ROLE.STUDENT,
        email: `learner-${suffix}@login-scope.test`,
        status: 'ACTIVE'
      });
    }

    const [groupA] = await db
      .insert(schema.group)
      .values({ name: `Login scope A ${suffix}`, organizationId: orgAId })
      .returning();
    const [courseA] = await db
      .insert(schema.course)
      .values({ title: 'Login scope course', description: '', groupId: groupA.id, slug: `login-scope-${suffix}` })
      .returning();
    courseAId = courseA.id;
    await db.insert(schema.groupmember).values({ groupId: groupA.id, profileId: learnerId, roleId: ROLE.STUDENT });

    const [cohortA] = await db
      .insert(schema.cohort)
      .values({ organizationId: orgAId, name: `Login scope cohort ${suffix}`, status: 'ACTIVE' })
      .returning();
    cohortAId = cohortA.id;
    await db.insert(schema.cohortMember).values({ cohortId: cohortAId, profileId: learnerId, roleId: ROLE.STUDENT });

    await db.insert(schema.analyticsLoginEvents).values({ userId: learnerId });
  });

  afterAll(async () => {
    const profileIds = [learnerId, outsiderId];
    await db.delete(schema.analyticsLoginEvents).where(inArray(schema.analyticsLoginEvents.userId, profileIds));
    await db.delete(schema.cohortMember).where(eq(schema.cohortMember.cohortId, cohortAId));
    await db.delete(schema.cohort).where(eq(schema.cohort.id, cohortAId));
    await db.delete(schema.groupmember).where(eq(schema.groupmember.profileId, learnerId));
    await db.delete(schema.course).where(eq(schema.course.id, courseAId));
    await db.delete(schema.group).where(inArray(schema.group.organizationId, [orgAId, orgBId]));
    await db
      .delete(schema.organizationmember)
      .where(inArray(schema.organizationmember.organizationId, [orgAId, orgBId]));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgAId, orgBId]));
  });

  it('records a member login once per day and moves last_active_at forward', async () => {
    expect(await recordOrgMemberLogin(orgBId, learnerId)).toBe('recorded');
    expect(await recordOrgMemberLogin(orgBId, learnerId)).toBe('already_recorded');

    const orgBRows = (await loginRows(learnerId)).filter((row) => row.organizationId === orgBId);
    expect(orgBRows).toHaveLength(1);
    expect(await memberLastActiveAt(orgBId)).not.toBeNull();
    expect(await memberLastActiveAt(orgAId)).toBeNull();
  });

  it('writes nothing for an organization the user is not a member of', async () => {
    expect(await recordOrgMemberLogin(orgAId, outsiderId)).toBe('not_member');
    expect(await loginRows(outsiderId)).toHaveLength(0);
  });

  it('shows no login in the audience of an organization the learner was not active in', async () => {
    const audienceA = await getOrganizationAudience(orgAId, { limit: 100 });
    const learnerInA = audienceA.items.find((item) => item.profileId === learnerId);
    expect(learnerInA?.lastLoginAt).toBeNull();
    expect(learnerInA?.lastActiveAt).toBeNull();

    const neverInA = await getOrganizationAudience(orgAId, {
      limit: 100,
      lastLoginBefore: 'never',
      excludeRecentJoiners: false
    });
    expect(neverInA.items.map((item) => item.profileId)).toContain(learnerId);

    const audienceB = await getOrganizationAudience(orgBId, { limit: 100 });
    const learnerInB = audienceB.items.find((item) => item.profileId === learnerId);
    expect(learnerInB?.lastLoginAt).not.toBeNull();

    const memberA = await getOrganizationAudienceMember(orgAId, learnerInA!.id);
    expect(memberA?.lastLoginAt).toBeNull();
  });

  it('shows no login in course people or the cohort roster of the other organization', async () => {
    const coursePeople = await getPaginatedCourseMembers(courseAId, { page: 1, limit: 20 });
    expect(coursePeople.items.find((item) => item.profileId === learnerId)?.lastLoginAt).toBeNull();

    const cohortPeople = await getPaginatedCohortPeople(cohortAId, {
      page: 1,
      limit: 20,
      sortBy: 'lastLogin',
      sortOrder: 'desc'
    });
    expect(cohortPeople.items.find((item) => item.profileId === learnerId)?.lastLoginAt).toBeNull();
  });

  it('counts logins on the dashboard chart only for the organization they happened in', async () => {
    const totalLogins = (rows: Array<{ count: number }>) => rows.reduce((total, row) => total + Number(row.count), 0);

    expect(totalLogins(await getOrgStudentLoginsByDayOfWeek(orgAId, 7))).toBe(0);
    expect(totalLogins(await getOrgStudentLoginsByDayOfWeek(orgBId, 7))).toBe(1);
  });

  it('reports last login per organization for learner progress', async () => {
    expect(await getLastLogin(orgAId, learnerId)).toBeNull();
    expect(await getLastLogin(orgBId, learnerId)).not.toBeNull();

    expect((await getLastSeenForUserIds(orgAId, [learnerId])).get(learnerId)).toBeNull();
    expect((await getLastSeenForUserIds(orgBId, [learnerId])).get(learnerId)).not.toBeNull();
  });

  it('counts each day once in the login streak when a day has a sign-in row and an organization row', async () => {
    const streakDays = 60;
    const cursorDate = new Date();
    const loginRowsByDay: Array<typeof schema.analyticsLoginEvents.$inferInsert> = [];

    for (let day = 0; day < streakDays; day += 1) {
      const loggedInDate = cursorDate.toISOString().slice(0, 10);
      loginRowsByDay.push(
        { userId: outsiderId, loggedInDate },
        { userId: outsiderId, organizationId: orgBId, loggedInDate }
      );
      cursorDate.setDate(cursorDate.getDate() - 1);
    }

    await db.insert(schema.analyticsLoginEvents).values(loginRowsByDay);

    expect(await getUserLoginStreak(outsiderId)).toEqual({ daysActive: streakDays });
  });
});
