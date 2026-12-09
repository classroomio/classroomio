import { randomUUID } from 'node:crypto';

import { inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { createOrganization } from '@cio/db/queries/organization';
import { suggestCourseMergeGroups } from '@cio/core/services/course/merge';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const LESSONS = ['Intro', 'Spreadsheets', 'Pivot tables', 'Charts', 'Final project'];

describe.skipIf(!shouldRun)('suggesting courses to merge (database)', () => {
  const suffix = `${Date.now()}`;
  const organizationIds: string[] = [];
  const courseIds: string[] = [];

  async function createOrg() {
    const organization = await createOrganization({ name: `merge-suggest-${suffix}-${organizationIds.length}` });
    organizationIds.push(organization.id);

    return organization.id;
  }

  async function createPeople(label: string, count: number) {
    const profileIds: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const profileId = randomUUID();
      const email = `${label}-${profileId}@example.com`;
      await db.insert(schema.user).values({ id: profileId, name: label, email });
      await db
        .insert(schema.profile)
        .values({ id: profileId, fullname: label, username: `${label}-${profileId}`, email });
      profileIds.push(profileId);
    }

    return profileIds;
  }

  async function createCourse(
    organizationId: string,
    title: string,
    options: { lessons?: string[]; sourceCourseId?: string } = {}
  ) {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({
        title,
        description: 'Suggestion fixture',
        groupId: group!.id,
        sourceCourseId: options.sourceCourseId ?? null,
        isPublished: true
      })
      .returning();
    courseIds.push(course!.id);

    const lessons = (options.lessons ?? LESSONS).map((lessonTitle, index) => ({
      courseId: course!.id,
      title: lessonTitle,
      slug: `${lessonTitle.toLowerCase().replace(/\s+/g, '-')}-${randomUUID().slice(0, 8)}`,
      order: index + 1
    }));
    if (lessons.length > 0) await db.insert(schema.lesson).values(lessons);

    return { courseId: course!.id, groupId: group!.id };
  }

  async function enroll(groupId: string, profileIds: string[], roleId: number = ROLE.STUDENT) {
    await db.insert(schema.groupmember).values(profileIds.map((profileId) => ({ groupId, profileId, roleId })));
  }

  async function suggestedGroups(organizationId: string) {
    const suggestions = await suggestCourseMergeGroups(organizationId);

    return suggestions.map((suggestion) => [...suggestion.courseIds].sort());
  }

  afterAll(async () => {
    if (organizationIds.length === 0) return;

    if (courseIds.length > 0) {
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    const groupIds = (
      await db
        .select({ id: schema.group.id })
        .from(schema.group)
        .where(inArray(schema.group.organizationId, organizationIds))
    ).map((row) => row.id);
    if (groupIds.length > 0) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
  });

  it('suggests two batches with different students', async () => {
    const organizationId = await createOrg();
    const august = await createCourse(organizationId, 'Data Analysis - 23rd August');
    const september = await createCourse(organizationId, 'Data Analysis - 4th September');
    await enroll(august.groupId, await createPeople('august', 5));
    await enroll(september.groupId, await createPeople('september', 5));

    expect(await suggestedGroups(organizationId)).toEqual([[august.courseId, september.courseId].sort()]);
  });

  it('still suggests a batch when one shared student is a retake', async () => {
    const organizationId = await createOrg();
    const august = await createCourse(organizationId, 'Data Analysis - 23rd August');
    const september = await createCourse(organizationId, 'Data Analysis - 4th September');
    const [retaker] = await createPeople('retaker', 1);
    await enroll(august.groupId, [retaker!, ...(await createPeople('august', 9))]);
    await enroll(september.groupId, [retaker!, ...(await createPeople('september', 9))]);

    expect(await suggestedGroups(organizationId)).toEqual([[august.courseId, september.courseId].sort()]);
  });

  it('does not suggest a copy that has the same students', async () => {
    const organizationId = await createOrg();
    const original = await createCourse(organizationId, 'Data Analysis');
    const backup = await createCourse(organizationId, 'Data Analysis (copy)');
    const students = await createPeople('same', 5);
    await enroll(original.groupId, students);
    await enroll(backup.groupId, students);

    expect(await suggestedGroups(organizationId)).toEqual([]);
  });

  it('suggests a copy that has no students yet', async () => {
    const organizationId = await createOrg();
    const august = await createCourse(organizationId, 'Data Analysis - 23rd August');
    const upcoming = await createCourse(organizationId, 'Data Analysis - 4th September');
    await enroll(august.groupId, await createPeople('august', 5));

    expect(await suggestedGroups(organizationId)).toEqual([[august.courseId, upcoming.courseId].sort()]);
  });

  it('ignores the tutor who teaches every batch', async () => {
    const organizationId = await createOrg();
    const august = await createCourse(organizationId, 'Data Analysis - 23rd August');
    const september = await createCourse(organizationId, 'Data Analysis - 4th September');
    const [tutor] = await createPeople('tutor', 1);
    await enroll(august.groupId, [tutor!], ROLE.TUTOR);
    await enroll(september.groupId, [tutor!], ROLE.TUTOR);
    await enroll(august.groupId, await createPeople('august', 3));
    await enroll(september.groupId, await createPeople('september', 3));

    expect(await suggestedGroups(organizationId)).toEqual([[august.courseId, september.courseId].sort()]);
  });

  it('finds two batches that match each other but not an older course with the same title', async () => {
    const organizationId = await createOrg();
    await createCourse(organizationId, 'Data Analysis', { lessons: ['History of statistics', 'Probability'] });
    const august = await createCourse(organizationId, 'Data Analysis - 23rd August');
    const september = await createCourse(organizationId, 'Data Analysis - 4th September');

    expect(await suggestedGroups(organizationId)).toEqual([[august.courseId, september.courseId].sort()]);
  });

  it('keeps two courses that share their students out of one group, even through a third', async () => {
    const organizationId = await createOrg();
    const first = await createCourse(organizationId, 'Data Analysis - 23rd August');
    const middle = await createCourse(organizationId, 'Data Analysis - 4th September');
    const repeat = await createCourse(organizationId, 'Data Analysis - 9th October');
    const firstStudents = await createPeople('first', 4);
    await enroll(first.groupId, firstStudents);
    await enroll(middle.groupId, await createPeople('middle', 4));
    await enroll(repeat.groupId, firstStudents);

    const groups = await suggestedGroups(organizationId);

    expect(groups).toEqual([[first.courseId, middle.courseId].sort()]);
    expect(groups.flat()).not.toContain(repeat.courseId);
  });

  it('needs different students for a course cloned from another, too', async () => {
    const organizationId = await createOrg();
    const original = await createCourse(organizationId, 'Excel basics');
    const sameClass = await createCourse(organizationId, 'Spreadsheet skills', {
      lessons: ['Something else'],
      sourceCourseId: original.courseId
    });
    const newClass = await createCourse(organizationId, 'Excel for managers', {
      lessons: ['Another topic'],
      sourceCourseId: original.courseId
    });
    const students = await createPeople('cloned', 4);
    await enroll(original.groupId, students);
    await enroll(sameClass.groupId, students);
    await enroll(newClass.groupId, await createPeople('new-class', 4));

    expect(await suggestedGroups(organizationId)).toEqual([[original.courseId, newClass.courseId].sort()]);
  });
});
