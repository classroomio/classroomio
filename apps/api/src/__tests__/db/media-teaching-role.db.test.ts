import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getCourseIdOfAssetTarget } from '@cio/db/queries/assets';
import { isCourseTeacherInOrg } from '@cio/db/queries/group';
import { createOrganization } from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('who teaches in an organization (database)', () => {
  const suffix = `${Date.now()}`;
  const organizationIds: string[] = [];
  const groupIds: string[] = [];
  const profileIds: string[] = [];
  let orgId = '';
  let otherOrgId = '';
  let course = { id: '', groupId: '' };
  let deletedCourse = { id: '', groupId: '' };
  let otherOrgCourse = { id: '', groupId: '' };

  async function addOrg(label: string) {
    const organization = await createOrganization({ name: `media-role-${label}-${suffix}` });
    organizationIds.push(organization.id);

    return organization.id;
  }

  async function addCourse(organizationId: string, status = 'ACTIVE') {
    const [group] = await db
      .insert(schema.group)
      .values({ name: `media-role-${suffix}`, organizationId })
      .returning();
    groupIds.push(group.id);
    const [created] = await db
      .insert(schema.course)
      .values({ title: 'Media role', description: 'Media role fixture', groupId: group.id, status })
      .returning();

    return { id: created.id, groupId: group.id };
  }

  async function addPerson(
    inOrg: { roleId: number; status?: 'ACTIVE' | 'DEACTIVATED' | 'ARCHIVED' } | null,
    inCourse: { groupId: string; roleId: number } | null
  ) {
    const id = crypto.randomUUID();
    const email = `media-role-${id}@example.com`;
    profileIds.push(id);
    await db.insert(schema.user).values({ id, name: 'Media role', email });
    await db.insert(schema.profile).values({ id, fullname: 'Media role', username: `media-role-${id}`, email });
    if (inOrg) await db.insert(schema.organizationmember).values({ organizationId: orgId, profileId: id, ...inOrg });
    if (inCourse) await db.insert(schema.groupmember).values({ profileId: id, email, ...inCourse });

    return id;
  }

  beforeAll(async () => {
    orgId = await addOrg('own');
    otherOrgId = await addOrg('other');
    course = await addCourse(orgId);
    deletedCourse = await addCourse(orgId, 'DELETED');
    otherOrgCourse = await addCourse(otherOrgId);
  });

  afterAll(async () => {
    if (groupIds.length > 0) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      const courseIds = [course.id, deletedCourse.id, otherOrgCourse.id].filter(Boolean);
      const exercises = db
        .select({ id: schema.exercise.id })
        .from(schema.exercise)
        .where(inArray(schema.exercise.courseId, courseIds));
      await db.delete(schema.question).where(inArray(schema.question.exerciseId, exercises));
      await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courseIds));
      await db.delete(schema.courseActivity).where(inArray(schema.courseActivity.courseId, courseIds));
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (organizationIds.length > 0) {
      await db
        .delete(schema.organizationmember)
        .where(inArray(schema.organizationmember.organizationId, organizationIds));
      await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    }
    if (profileIds.length > 0) {
      await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
      await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
    }
  });

  it.each([ROLE.ADMIN, ROLE.TUTOR])('counts a student of the organization with role %i in a course', async (roleId) => {
    const person = await addPerson({ roleId: ROLE.STUDENT }, { groupId: course.groupId, roleId });

    expect(await isCourseTeacherInOrg(orgId, person)).toBe(true);
    expect(await isCourseTeacherInOrg(otherOrgId, person)).toBe(false);
  });

  it('does not count someone who is only a student', async () => {
    const person = await addPerson({ roleId: ROLE.STUDENT }, { groupId: course.groupId, roleId: ROLE.STUDENT });

    expect(await isCourseTeacherInOrg(orgId, person)).toBe(false);
  });

  it('stops counting a course tutor who is made a student of the course, or taken off it', async () => {
    const person = await addPerson({ roleId: ROLE.STUDENT }, { groupId: course.groupId, roleId: ROLE.TUTOR });
    const ofPerson = eq(schema.groupmember.profileId, person);

    await db.update(schema.groupmember).set({ roleId: ROLE.STUDENT }).where(ofPerson);
    expect(await isCourseTeacherInOrg(orgId, person)).toBe(false);

    await db.update(schema.groupmember).set({ roleId: ROLE.TUTOR }).where(ofPerson);
    expect(await isCourseTeacherInOrg(orgId, person)).toBe(true);

    await db.delete(schema.groupmember).where(ofPerson);
    expect(await isCourseTeacherInOrg(orgId, person)).toBe(false);
  });

  it('does not count a course role that outlived the membership of the organization', async () => {
    const inCourse = { groupId: course.groupId, roleId: ROLE.TUTOR };
    const removed = await addPerson(null, inCourse);
    const deactivated = await addPerson({ roleId: ROLE.TUTOR, status: 'DEACTIVATED' }, inCourse);
    const archived = await addPerson({ roleId: ROLE.STUDENT, status: 'ARCHIVED' }, inCourse);

    expect(await isCourseTeacherInOrg(orgId, removed)).toBe(false);
    expect(await isCourseTeacherInOrg(orgId, deactivated)).toBe(false);
    expect(await isCourseTeacherInOrg(orgId, archived)).toBe(false);
  });

  it('does not count a course of another organization, or a deleted one', async () => {
    const elsewhere = await addPerson(
      { roleId: ROLE.STUDENT },
      { groupId: otherOrgCourse.groupId, roleId: ROLE.TUTOR }
    );
    const ofDeleted = await addPerson({ roleId: ROLE.STUDENT }, { groupId: deletedCourse.groupId, roleId: ROLE.TUTOR });

    expect(await isCourseTeacherInOrg(orgId, elsewhere)).toBe(false);
    expect(await isCourseTeacherInOrg(orgId, ofDeleted)).toBe(false);
  });

  it('finds the course of each kind of target, inside the organization only', async () => {
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ title: 'Lesson', slug: 'lesson', order: 1, courseId: course.id })
      .returning();
    const [activity] = await db
      .insert(schema.courseActivity)
      .values({ courseId: course.id, kind: 'scorm', title: 'Activity', slug: 'activity', order: 1 })
      .returning();
    const [exercise] = await db
      .insert(schema.exercise)
      .values({ title: 'Exercise', slug: 'exercise', order: 1, courseId: course.id })
      .returning();
    await db
      .insert(schema.questionType)
      .values({ id: 1, label: 'Single answer', typename: 'RADIO' })
      .onConflictDoNothing();
    const [question] = await db
      .insert(schema.question)
      .values({ title: 'Question', exerciseId: exercise.id, questionTypeId: 1 })
      .returning();
    const targets = [
      { targetType: 'lesson', targetId: lesson.id },
      { targetType: 'activity', targetId: activity.id },
      { targetType: 'exercise', targetId: exercise.id },
      { targetType: 'question', targetId: String(question.id) }
    ];

    for (const target of targets) {
      expect(await getCourseIdOfAssetTarget(orgId, target)).toBe(course.id);
      expect(await getCourseIdOfAssetTarget(otherOrgId, target)).toBeNull();
    }
  });

  it('finds no course for a lesson of a deleted course', async () => {
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ title: 'Lesson', slug: 'lesson', order: 1, courseId: deletedCourse.id })
      .returning();

    expect(await getCourseIdOfAssetTarget(orgId, { targetType: 'lesson', targetId: lesson.id })).toBeNull();
  });

  it.each([
    { targetType: 'lesson', targetId: 'not-an-id' },
    { targetType: 'lesson', targetId: '11111111-1111-4111-8111-111111111111' },
    { targetType: 'question', targetId: 'not-a-number' },
    { targetType: 'submission_answer', targetId: '11111111-1111-4111-8111-111111111111' }
  ])('finds no course for $targetType $targetId', async (target) => {
    expect(await getCourseIdOfAssetTarget(orgId, target)).toBeNull();
  });
});
