import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getCourseContentItems, resetStudentCourseProgress } from '@cio/db/queries/course';
import { createOrganization } from '@cio/db/queries/organization';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('a student retaking a course in a second cohort (database)', () => {
  const suffix = `${Date.now()}`;
  const profileId = randomUUID();
  const cohortIds: string[] = [];
  let organizationId = '';
  let courseId = '';
  let lessonId = '';
  let firstMemberId = '';
  let secondMemberId = '';

  async function linkCohort(name: string) {
    const [cohort] = await db.insert(schema.cohort).values({ name, organizationId }).returning();
    const [group] = await db.insert(schema.group).values({ name, organizationId }).returning();
    await db.insert(schema.cohortCourse).values({ cohortId: cohort.id, courseId, groupId: group.id });
    cohortIds.push(cohort.id);

    return group.id;
  }

  async function enroll(groupId: string) {
    const [member] = await db
      .insert(schema.groupmember)
      .values({ groupId, profileId, roleId: ROLE.STUDENT })
      .returning();

    return member.id;
  }

  async function issueCertificate(groupMemberId: string, cycleNumber: number) {
    const [record] = await db
      .insert(schema.courseCompletionRecord)
      .values({ courseId, groupMemberId, profileId, status: 'completed', dueDate: new Date().toISOString() })
      .returning();
    await db.insert(schema.courseCertificateIssue).values({
      courseId,
      profileId,
      courseCompletionRecordId: record.id,
      cycleNumber,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString()
    });
  }

  async function certificateCount() {
    const rows = await db
      .select({ id: schema.courseCertificateIssue.id })
      .from(schema.courseCertificateIssue)
      .where(eq(schema.courseCertificateIssue.courseId, courseId));

    return rows.length;
  }

  beforeAll(async () => {
    const organization = await createOrganization({ name: `retake-${suffix}`, siteName: `retake-${suffix}` });
    organizationId = organization.id;
    const email = `retake-${suffix}@cohort-retake.test`;
    await db.insert(schema.user).values({ id: profileId, name: 'Retake', email, emailVerified: true });
    await db.insert(schema.profile).values({ id: profileId, fullname: 'Retake', username: `retake-${suffix}`, email });

    const [directGroup] = await db.insert(schema.group).values({ name: 'Direct', organizationId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Retake course', description: 'Fixture', groupId: directGroup.id, isPublished: true })
      .returning();
    courseId = course.id;
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ courseId, title: 'Lesson one', slug: `lesson-one-${suffix}`, order: 1 })
      .returning();
    lessonId = lesson.id;

    firstMemberId = await enroll(await linkCohort('First run'));
    await db
      .insert(schema.lessonCompletion)
      .values({ lessonId, profileId, groupMemberId: firstMemberId, isComplete: true });
    secondMemberId = await enroll(await linkCohort('Second run'));
  });

  afterAll(async () => {
    if (!organizationId) return;

    await db.delete(schema.lessonCompletion).where(eq(schema.lessonCompletion.profileId, profileId));
    await db.delete(schema.courseCertificateIssue).where(eq(schema.courseCertificateIssue.profileId, profileId));
    await db.delete(schema.courseCompletionRecord).where(eq(schema.courseCompletionRecord.profileId, profileId));
    await db.delete(schema.groupmember).where(eq(schema.groupmember.profileId, profileId));
    await db.delete(schema.cohortCourse).where(inArray(schema.cohortCourse.cohortId, cohortIds));
    await db.delete(schema.cohort).where(inArray(schema.cohort.id, cohortIds));
    await db.delete(schema.lesson).where(eq(schema.lesson.courseId, courseId));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.group).where(eq(schema.group.organizationId, organizationId));
  });

  it("shows the second cohort's progress, not the first cohort's", async () => {
    const items = await getCourseContentItems(courseId, profileId);

    expect(items.find((item) => item.id === lessonId)?.isComplete).toBe(false);
  });

  it("keeps the first cohort's certificate when the second enrollment is reset", async () => {
    await issueCertificate(firstMemberId, 1);
    await issueCertificate(secondMemberId, 2);

    const deleted = await resetStudentCourseProgress({ courseId, groupMemberId: secondMemberId, profileId });

    expect(deleted.summary.courseCertificateIssues).toBe(1);
    expect(await certificateCount()).toBe(1);
  });
});
