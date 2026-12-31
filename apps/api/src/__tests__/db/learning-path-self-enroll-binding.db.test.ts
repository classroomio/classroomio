import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { setInviteBindingHandler } from '@cio/db/auth';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@cio/utils/constants/error-codes';

import { inviteStudentsToCourseByEmail } from '@api/services/course/invite';
import { enrollInLearningPath } from '@api/services/learning-path/enrollment';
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

describe.skipIf(!shouldRun)('learning path self-enrollment binds the learner to their email (database)', () => {
  const orgId = randomUUID();
  const siteName = `path-bind-${orgId.slice(0, 8)}`;
  const userIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds: string[] = [];
  let adminId = '';
  let invitedCourseId = '';
  let pathId = '';

  const learnerEmail = (label: string) => `${label}-${siteName}@path-bind.test`;

  const createUser = async (label: string, emailVerified: boolean) => {
    const email = learnerEmail(label);
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified }).returning();
    await db
      .insert(schema.profile)
      .values({ id: userRow.id, fullname: label, username: `${label}-${siteName}`, email });
    userIds.push(userRow.id);

    return { id: userRow.id, email, emailVerified };
  };

  const createCourse = async (label: string) => {
    const [group] = await db.insert(schema.group).values({ name: label, organizationId: orgId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({
        title: label,
        description: '',
        groupId: group.id,
        slug: `${label}-${siteName}`,
        isPublished: true,
        status: 'ACTIVE'
      })
      .returning();
    groupIds.push(group.id);
    courseIds.push(course.id);

    return course.id;
  };

  const orgMembersFor = (email: string, profileId: string) =>
    db
      .select()
      .from(schema.organizationmember)
      .where(eq(schema.organizationmember.organizationId, orgId))
      .then((rows) => rows.filter((row) => row.email === email || row.profileId === profileId));

  const inviteByEmail = (email: string) =>
    inviteStudentsToCourseByEmail(invitedCourseId, adminId, [email], {
      sendEmail: false,
      reissue: 'always',
      inviteSource: 'TEST'
    });

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Path bind ${siteName}`, siteName });
    const admin = await createUser('admin', true);
    adminId = admin.id;
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true, status: 'ACTIVE' });

    invitedCourseId = await createCourse('invited-course');
    const pathCourseId = await createCourse('path-course');
    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId: orgId.slice(0, 8),
        organizationId: orgId,
        name: 'Open path',
        description: '',
        isPublished: true,
        selfEnrollment: true
      })
      .returning();
    pathId = path.id;
    await db.insert(schema.learningPathCourse).values({ learningPathId: pathId, courseId: pathCourseId, order: 1 });
  });

  afterAll(async () => {
    if (pathId) {
      await db.delete(schema.learningPathMember).where(eq(schema.learningPathMember.learningPathId, pathId));
      await db.delete(schema.learningPathCourse).where(eq(schema.learningPathCourse.learningPathId, pathId));
      await db.delete(schema.learningPath).where(eq(schema.learningPath.id, pathId));
    }

    if (groupIds.length > 0) {
      const groupMemberIds = db
        .select({ id: schema.groupmember.id })
        .from(schema.groupmember)
        .where(inArray(schema.groupmember.groupId, groupIds));
      await db
        .delete(schema.courseEnrollmentGrant)
        .where(inArray(schema.courseEnrollmentGrant.groupmemberId, groupMemberIds));
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }

    await db.delete(schema.organizationInviteAudit).where(eq(schema.organizationInviteAudit.organizationId, orgId));
    await db.delete(schema.organizationInvite).where(eq(schema.organizationInvite.organizationId, orgId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('links an invited learner who self-enrolls in a public path to their pending membership and fulfils the invite', async () => {
    const learner = await createUser('verified', true);
    await inviteByEmail(learner.email);

    await enrollInLearningPath(pathId, learner);

    const orgMembers = await orgMembersFor(learner.email, learner.id);
    const [invite] = await db
      .select()
      .from(schema.organizationInvite)
      .where(
        and(eq(schema.organizationInvite.organizationId, orgId), eq(schema.organizationInvite.email, learner.email))
      );
    const [invitedCourse] = await db.select().from(schema.course).where(eq(schema.course.id, invitedCourseId));
    const courseMembership = await db
      .select()
      .from(schema.groupmember)
      .where(and(eq(schema.groupmember.groupId, invitedCourse.groupId!), eq(schema.groupmember.profileId, learner.id)));
    const pathMembership = await db
      .select()
      .from(schema.learningPathMember)
      .where(
        and(eq(schema.learningPathMember.learningPathId, pathId), eq(schema.learningPathMember.profileId, learner.id))
      );

    expect(orgMembers).toHaveLength(1);
    expect(orgMembers[0]).toMatchObject({ profileId: learner.id, email: learner.email, roleId: ROLE.STUDENT });
    expect(invite.acceptedAt).not.toBeNull();
    expect(invite.acceptedByProfileId).toBe(learner.id);
    expect(courseMembership).toHaveLength(1);
    expect(pathMembership).toHaveLength(1);
  });

  it('asks an unverified learner to verify before taking over the pending membership, changing nothing', async () => {
    const learner = await createUser('unverified', false);
    await inviteByEmail(learner.email);

    await expect(enrollInLearningPath(pathId, learner)).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_NOT_VERIFIED,
      statusCode: 403
    });

    const orgMembers = await orgMembersFor(learner.email, learner.id);
    const pathMembership = await db
      .select()
      .from(schema.learningPathMember)
      .where(
        and(eq(schema.learningPathMember.learningPathId, pathId), eq(schema.learningPathMember.profileId, learner.id))
      );

    expect(orgMembers).toHaveLength(1);
    expect(orgMembers[0]).toMatchObject({ profileId: null, email: learner.email });
    expect(pathMembership).toHaveLength(0);
  });

  it('gives a learner with no invite one membership that carries their email', async () => {
    const learner = await createUser('uninvited', true);

    await enrollInLearningPath(pathId, learner);

    const orgMembers = await orgMembersFor(learner.email, learner.id);

    expect(orgMembers).toHaveLength(1);
    expect(orgMembers[0]).toMatchObject({ profileId: learner.id, email: learner.email, roleId: ROLE.STUDENT });
  });
});
