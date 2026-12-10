import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@cio/utils/constants/error-codes';

import { createAudienceService } from '@api/services/v1/audience';
import { enrollCourseStudentService } from '@api/services/v1/courses/enrollments';
import { setStudentLessonCompletionService } from '@api/services/v1/courses/student';
import type { TAutomationPrincipal } from '@api/utils/automation-principal';
import { setInviteBindingHandler } from '@cio/db/auth';
import { bindProfileInOrg, runBindingSideEffects } from '@api/services/organization/invite-binding';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

setInviteBindingHandler(async (tx, params) => {
  const result = await bindProfileInOrg(tx, params);

  return {
    member: result.member,
    createdMember: result.createdMember,
    sideEffects: [() => runBindingSideEffects(result, params)]
  };
});

describe.skipIf(!shouldRun)('activating API-enrolled students (database)', () => {
  const orgId = randomUUID();
  const siteName = `activation-${orgId.slice(0, 8)}`;
  const userIds: string[] = [];
  let adminId = '';
  let tutorId = '';
  let groupId = '';
  let courseId = '';
  let lessonId = '';

  const studentEmail = (label: string) => `${label}-${siteName}@activation.test`;

  const principal = (): TAutomationPrincipal => ({
    automationKey: { id: randomUUID(), createdByProfileId: adminId, organizationId: orgId } as never,
    oauthClientId: null
  });

  const createStaff = async (label: string, roleId: number) => {
    const email = studentEmail(label);
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db
      .insert(schema.profile)
      .values({ id: userRow.id, fullname: label, username: `${label}-${siteName}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: userRow.id, roleId, verified: true, status: 'ACTIVE' });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const enroll = (email: string, activate: boolean, actorId = adminId, name?: string) =>
    enrollCourseStudentService(orgId, actorId, { courseId }, { email, sendEmail: false, activate, name }, principal());

  const completeLesson = (memberId: string) =>
    setStudentLessonCompletionService(orgId, adminId, { courseId, memberId, lessonId }, { isComplete: true });

  const findUser = async (email: string) => {
    const [row] = await db.select().from(schema.user).where(eq(schema.user.email, email)).limit(1);
    if (row) userIds.push(row.id);

    return row;
  };

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Activation ${siteName}`, siteName });
    adminId = await createStaff('admin', ROLE.ADMIN);
    tutorId = await createStaff('tutor', ROLE.TUTOR);
    const [group] = await db.insert(schema.group).values({ name: 'Activation', organizationId: orgId }).returning();
    groupId = group.id;
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Activation', description: '', groupId, slug: siteName, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseId = course.id;
    await db.insert(schema.groupmember).values({ groupId, profileId: tutorId, roleId: ROLE.TUTOR });
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ courseId, title: 'Lesson one', slug: `lesson-one-${siteName}`, order: 1, isUnlocked: true })
      .returning();
    lessonId = lesson.id;
  });

  afterAll(async () => {
    if (courseId) {
      const lessonIds = db
        .select({ id: schema.lesson.id })
        .from(schema.lesson)
        .where(eq(schema.lesson.courseId, courseId));
      await db.delete(schema.lessonCompletion).where(inArray(schema.lessonCompletion.lessonId, lessonIds));
      await db.delete(schema.lesson).where(eq(schema.lesson.courseId, courseId));
      await db.delete(schema.course).where(eq(schema.course.id, courseId));
    }

    if (groupId) {
      await db.delete(schema.groupmember).where(eq(schema.groupmember.groupId, groupId));
      await db.delete(schema.group).where(eq(schema.group.id, groupId));
    }

    await db.delete(schema.organizationInvite).where(eq(schema.organizationInvite.organizationId, orgId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('activates a pending audience student enrolled by email, enrolling them through their invite', async () => {
    const email = studentEmail('pending');
    await createAudienceService(orgId, adminId, { email, sendEmail: false });
    const pending = await enroll(email, false);

    expect(pending).toMatchObject({ status: 'invited', memberId: null });

    const activated = await enroll(email, true, adminId, 'Maya Okafor');

    expect(activated).toMatchObject({ status: 'activated', memberId: expect.any(String) });
    await expect(completeLesson(activated.memberId!)).resolves.toMatchObject({ isComplete: true });

    const user = await findUser(email);
    const [member] = await db.select().from(schema.groupmember).where(eq(schema.groupmember.id, activated.memberId!));
    const [orgMember] = await db
      .select()
      .from(schema.organizationmember)
      .where(and(eq(schema.organizationmember.organizationId, orgId), eq(schema.organizationmember.email, email)));
    const grants = await db
      .select()
      .from(schema.courseEnrollmentGrant)
      .where(eq(schema.courseEnrollmentGrant.groupmemberId, activated.memberId!));
    const sessions = await db.select().from(schema.session).where(eq(schema.session.userId, user.id));
    const accounts = await db.select().from(schema.account).where(eq(schema.account.userId, user.id));
    const invites = await db
      .select()
      .from(schema.organizationInvite)
      .where(and(eq(schema.organizationInvite.organizationId, orgId), eq(schema.organizationInvite.email, email)));

    const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, user.id));

    expect(profile.fullname).toBe('Maya Okafor');
    expect(user.emailVerified).toBe(false);
    expect(sessions).toHaveLength(0);
    expect(accounts).toHaveLength(0);
    expect(member.profileId).toBe(user.id);
    expect(orgMember.profileId).toBe(user.id);
    expect(grants.every((grant) => grant.profileId === user.id)).toBe(true);
    expect(invites.some((invite) => invite.acceptedAt !== null)).toBe(true);
    expect(invites.every((invite) => invite.acceptedAt !== null || invite.isRevoked)).toBe(true);

    await expect(enroll(email, true)).resolves.toMatchObject({ status: 'already_enrolled', memberId: member.id });
  });

  it('activates a new email in one call, with no audience step', async () => {
    const email = studentEmail('fresh');

    const activated = await enroll(email, true, adminId, 'Jonas Berg');

    expect(activated.status).toBe('activated');
    await expect(completeLesson(activated.memberId!)).resolves.toMatchObject({ isComplete: true });

    const user = await findUser(email);
    const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, user.id));

    expect(user.emailVerified).toBe(false);
    expect(profile.fullname).toBe('Jonas Berg');
  });

  it('activates an existing ClassroomIO account new to the organization without changing the account', async () => {
    const email = studentEmail('existing');
    const [existingUser] = await db
      .insert(schema.user)
      .values({ name: 'existing', email, emailVerified: true })
      .returning();
    await db
      .insert(schema.profile)
      .values({ id: existingUser.id, fullname: 'existing', username: `existing-${siteName}`, email });
    userIds.push(existingUser.id);

    const activated = await enroll(email, true);

    expect(activated.status).toBe('activated');
    await expect(completeLesson(activated.memberId!)).resolves.toMatchObject({ isComplete: true });

    const usersWithEmail = await db.select().from(schema.user).where(eq(schema.user.email, email));
    const [member] = await db.select().from(schema.groupmember).where(eq(schema.groupmember.id, activated.memberId!));

    expect(usersWithEmail).toHaveLength(1);
    expect(usersWithEmail[0].emailVerified).toBe(true);
    expect((await db.select().from(schema.profile).where(eq(schema.profile.id, existingUser.id)))[0].fullname).toBe(
      'existing'
    );
    expect(member.profileId).toBe(existingUser.id);
  });

  it('activates a student whose email was added to the course twice in different letter case', async () => {
    const email = studentEmail('twice');
    const [upperRow] = await db
      .insert(schema.groupmember)
      .values({ groupId, email: email.toUpperCase(), roleId: ROLE.STUDENT })
      .returning();
    await db.insert(schema.groupmember).values({ groupId, email, roleId: ROLE.STUDENT });

    const activated = await enroll(email, true);
    const user = await findUser(email);
    const rows = await db
      .select()
      .from(schema.groupmember)
      .where(
        and(eq(schema.groupmember.groupId, groupId), inArray(schema.groupmember.email, [email, email.toUpperCase()]))
      );

    expect(activated).toMatchObject({ status: 'activated', memberId: upperRow.id });
    expect(rows.filter((row) => row.profileId === user.id)).toHaveLength(1);
  });

  it('refuses a course tutor who asks to activate, creating no account', async () => {
    const email = studentEmail('tutor-attempt');

    await expect(enroll(email, true, tutorId)).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.ORG_TEAM_NOT_AUTHORIZED
    });
    expect(await findUser(email)).toBeUndefined();
  });
});
