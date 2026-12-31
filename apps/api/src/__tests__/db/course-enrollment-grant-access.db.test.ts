import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { canProfileOpenCourse } from '@api/services/course/access';
import { db } from '@cio/db/drizzle';
import { getCourseMemberAccess, isUserCourseMemberOrOrgAdmin } from '@cio/db/queries/group';
import { grantCourseAccess } from '@cio/db/queries/learning-path';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('course access with the enrollment grant ledger (database)', () => {
  const orgId = randomUUID();
  const siteName = `grant-access-${orgId.slice(0, 8)}`;
  const profileIds: string[] = [];
  const pathIds: string[] = [];
  let groupId = '';
  let courseId = '';

  const enrollStudent = async (label: string) => {
    const email = `${label}-${siteName}@grant-access.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db
      .insert(schema.profile)
      .values({ id: userRow.id, fullname: label, username: `${label}-${siteName}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: userRow.id, roleId: ROLE.STUDENT, verified: true, status: 'ACTIVE' });
    const [member] = await db
      .insert(schema.groupmember)
      .values({ groupId, profileId: userRow.id, roleId: ROLE.STUDENT })
      .returning();
    profileIds.push(userRow.id);

    return { profileId: userRow.id, groupmemberId: member.id };
  };

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Grant access ${siteName}`, siteName });
    const [group] = await db.insert(schema.group).values({ name: 'Grant access', organizationId: orgId }).returning();
    groupId = group.id;
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Grant access', description: '', groupId, slug: siteName, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseId = course.id;
  });

  afterAll(async () => {
    await db.delete(schema.courseEnrollmentGrant).where(eq(schema.courseEnrollmentGrant.courseId, courseId));
    if (pathIds.length > 0) {
      await db.delete(schema.learningPathMember).where(inArray(schema.learningPathMember.learningPathId, pathIds));
      await db.delete(schema.learningPathCourse).where(inArray(schema.learningPathCourse.learningPathId, pathIds));
      await db.delete(schema.learningPath).where(inArray(schema.learningPath.id, pathIds));
    }
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.groupmember).where(eq(schema.groupmember.groupId, groupId));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('keeps access for a student enrolled before the grant ledger, with no grant yet', async () => {
    const student = await enrollStudent('legacy');

    const access = await getCourseMemberAccess(courseId, student.profileId);

    expect(access.hasLiveGrant).toBe(true);
  });

  it('gives access to a student with an unrevoked grant', async () => {
    const student = await enrollStudent('granted');
    await db
      .insert(schema.courseEnrollmentGrant)
      .values({ groupmemberId: student.groupmemberId, courseId, profileId: student.profileId, source: 'IMPORT' });

    const access = await getCourseMemberAccess(courseId, student.profileId);

    expect(access.hasLiveGrant).toBe(true);
  });

  it('denies access once every grant the student held is revoked', async () => {
    const student = await enrollStudent('revoked');
    const revokedAt = new Date().toISOString();
    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: student.groupmemberId,
      courseId,
      profileId: student.profileId,
      source: 'IMPORT',
      revokedAt
    });

    const access = await getCourseMemberAccess(courseId, student.profileId);

    expect(access.hasLiveGrant).toBe(false);
    expect(await isUserCourseMemberOrOrgAdmin(courseId, student.profileId)).toBe(false);
  });

  it('counts a student with a live grant as a course member', async () => {
    const student = await enrollStudent('member-granted');
    await db
      .insert(schema.courseEnrollmentGrant)
      .values({ groupmemberId: student.groupmemberId, courseId, profileId: student.profileId, source: 'IMPORT' });

    expect(await isUserCourseMemberOrOrgAdmin(courseId, student.profileId)).toBe(true);
  });

  it('opens the course at its own URL for a student who holds it only through a learning path', async () => {
    const student = await enrollStudent('path-only');
    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId: randomUUID().replace(/-/g, '').slice(0, 8),
        organizationId: orgId,
        name: 'Path access',
        description: '',
        sequentialUnlock: false,
        isPublished: true
      })
      .returning();
    pathIds.push(path.id);
    await db.insert(schema.learningPathCourse).values({ learningPathId: path.id, courseId, order: 0 });
    await db
      .insert(schema.learningPathMember)
      .values({ learningPathId: path.id, profileId: student.profileId, roleId: ROLE.STUDENT });
    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: student.groupmemberId,
      courseId,
      profileId: student.profileId,
      source: 'LEARNING_PATH',
      learningPathId: path.id
    });

    expect((await getCourseMemberAccess(courseId, student.profileId)).hasLiveGrant).toBe(true);
    expect(await canProfileOpenCourse(courseId, student.profileId)).toBe(true);
  });

  it('keeps when an active grant was given when it is granted again, and dates a reactivated grant from now', async () => {
    const student = await enrollStudent('regranted');
    const grantedAt = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [grant] = await db
      .insert(schema.courseEnrollmentGrant)
      .values({
        groupmemberId: student.groupmemberId,
        courseId,
        profileId: student.profileId,
        source: 'ADMIN_ADD',
        grantedAt
      })
      .returning();
    const regrant = {
      groupmemberId: student.groupmemberId,
      courseId,
      profileId: student.profileId,
      source: 'ADMIN_ADD' as const
    };

    const repeated = await grantCourseAccess(regrant);

    expect(repeated.id).toBe(grant.id);
    expect(new Date(repeated.grantedAt).getTime()).toBe(new Date(grantedAt).getTime());
    expect(repeated.revokedAt).toBeNull();

    await db
      .update(schema.courseEnrollmentGrant)
      .set({ revokedAt: new Date().toISOString() })
      .where(eq(schema.courseEnrollmentGrant.id, grant.id));
    const reactivated = await grantCourseAccess(regrant);

    expect(reactivated.id).toBe(grant.id);
    expect(reactivated.revokedAt).toBeNull();
    expect(new Date(reactivated.grantedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
  });
});
