import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getStuckItems } from '@cio/db/queries/learning-path';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type CourseKey = 'rootLessonFirst' | 'scormSectionFirst' | 'ungrouped' | 'scormInProgress';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

describe.skipIf(!shouldRun)('learning path stuck items follow the course outline order (database)', () => {
  const orgId = randomUUID();
  const siteName = `path-stuck-${orgId.slice(0, 8)}`;
  const courses = {} as Record<CourseKey, { id: string; groupId: string; pathCourseId: string }>;
  const lessons = {} as Record<CourseKey, string>;
  const profileIds: string[] = [];
  const packageVersionIds: string[] = [];
  const assetIds: string[] = [];
  let pathId = '';

  const createCourse = async (key: CourseKey, isContentGroupingEnabled: boolean) => {
    const [group] = await db.insert(schema.group).values({ name: key, organizationId: orgId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({
        title: key,
        description: '',
        groupId: group.id,
        slug: `${siteName}-${key}`,
        isPublished: true,
        status: 'ACTIVE',
        metadata: { goals: '', description: '', requirements: '', isContentGroupingEnabled }
      })
      .returning();
    courses[key] = { id: course.id, groupId: group.id, pathCourseId: '' };
  };

  const addSection = async (course: CourseKey, order: number) => {
    const [section] = await db
      .insert(schema.courseSection)
      .values({ courseId: courses[course].id, title: `${course} section ${order}`, order })
      .returning();

    return section.id;
  };

  const addLesson = async (course: CourseKey, order: number, sectionId: string | null) => {
    const [lesson] = await db
      .insert(schema.lesson)
      .values({
        courseId: courses[course].id,
        sectionId,
        title: `${course} lesson`,
        slug: `${siteName}-${course}-lesson`,
        order,
        completionPolicy: 'manual'
      })
      .returning();
    lessons[course] = lesson.id;
  };

  const addScorm = async (course: CourseKey, order: number, sectionId: string) => {
    const [activity] = await db
      .insert(schema.courseActivity)
      .values({
        courseId: courses[course].id,
        sectionId,
        kind: 'scorm',
        title: `${course} package`,
        slug: `${siteName}-${course}-scorm`,
        order
      })
      .returning();

    return activity.id;
  };

  const commitUnfinishedScorm = async (activityId: string, profileId: string, committedAt: string) => {
    const [asset] = await db
      .insert(schema.asset)
      .values({ organizationId: orgId, kind: 'scorm', title: 'Package zip' })
      .returning();
    const [version] = await db
      .insert(schema.contentPackageVersion)
      .values({
        assetId: asset.id,
        versionNumber: 1,
        isCurrent: true,
        status: 'ready',
        format: 'scorm12',
        uploadKey: `zip/${siteName}.zip`,
        contentPrefix: `scorm/${siteName}/v1`
      })
      .returning();
    const [unit] = await db
      .insert(schema.contentPackageUnit)
      .values({
        packageVersionId: version.id,
        identifier: 'sco',
        title: 'Module',
        position: 0,
        unitType: 'sco',
        href: 'index.html'
      })
      .returning();
    const [attempt] = await db
      .insert(schema.scormAttempt)
      .values({ activityId, profileId, packageVersionId: version.id, attemptNumber: 1 })
      .returning();
    await db.insert(schema.scormScoAttempt).values({
      attemptId: attempt.id,
      unitId: unit.id,
      cmi: { core: { lesson_status: 'incomplete' } },
      commitSeq: 1,
      lastCommitAt: committedAt
    });
    packageVersionIds.push(version.id);
    assetIds.push(asset.id);
  };

  const createStalledStudent = async (course: CourseKey) => {
    const email = `${course}-${siteName}@path-stuck.test`;
    const [user] = await db.insert(schema.user).values({ name: course, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: course, username: `${course}-${siteName}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: user.id, roleId: ROLE.STUDENT, verified: true, status: 'ACTIVE' });
    await db
      .insert(schema.groupmember)
      .values({ groupId: courses[course].groupId, profileId: user.id, roleId: ROLE.STUDENT });
    const [member] = await db
      .insert(schema.learningPathMember)
      .values({
        learningPathId: pathId,
        profileId: user.id,
        roleId: ROLE.STUDENT,
        enrolledAt: daysAgo(60),
        status: 'IN_PROGRESS'
      })
      .returning();
    await db.insert(schema.learningPathMemberCourse).values({
      learningPathMemberId: member.id,
      learningPathCourseId: courses[course].pathCourseId,
      status: 'IN_PROGRESS',
      startedAt: daysAgo(30)
    });
    profileIds.push(user.id);

    return user.id;
  };

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.organization).values({ id: orgId, name: `Path stuck ${siteName}`, siteName });

    await createCourse('rootLessonFirst', true);
    await createCourse('scormSectionFirst', true);
    await createCourse('ungrouped', false);

    const rootLessonFirstSection = await addSection('rootLessonFirst', 2);
    await addLesson('rootLessonFirst', 1, null);
    await addScorm('rootLessonFirst', 1, rootLessonFirstSection);

    const scormSectionFirstSection = await addSection('scormSectionFirst', 1);
    await addScorm('scormSectionFirst', 1, scormSectionFirstSection);
    await addLesson('scormSectionFirst', 2, null);

    const ungroupedFirstSection = await addSection('ungrouped', 1);
    const ungroupedSecondSection = await addSection('ungrouped', 2);
    await addScorm('ungrouped', 2, ungroupedFirstSection);
    await addLesson('ungrouped', 1, ungroupedSecondSection);

    await createCourse('scormInProgress', false);
    const scormInProgressSection = await addSection('scormInProgress', 1);
    await addLesson('scormInProgress', 1, scormInProgressSection);
    const scormInProgressActivity = await addScorm('scormInProgress', 2, scormInProgressSection);

    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId: randomUUID().replace(/-/g, '').slice(0, 8),
        organizationId: orgId,
        name: `Path stuck ${siteName}`,
        description: '',
        isPublished: true,
        sequentialUnlock: false
      })
      .returning();
    pathId = path.id;

    const courseKeys: CourseKey[] = ['rootLessonFirst', 'scormSectionFirst', 'ungrouped', 'scormInProgress'];
    for (const [index, key] of courseKeys.entries()) {
      const [link] = await db
        .insert(schema.learningPathCourse)
        .values({ learningPathId: pathId, courseId: courses[key].id, order: index + 1 })
        .returning();
      courses[key].pathCourseId = link.id;
    }

    for (const key of courseKeys) {
      const profileId = await createStalledStudent(key);
      if (key === 'scormInProgress') {
        await commitUnfinishedScorm(scormInProgressActivity, profileId, daysAgo(1));
      }
    }
  });

  afterAll(async () => {
    const courseIds = Object.values(courses).map((course) => course.id);
    const groupIds = Object.values(courses).map((course) => course.groupId);

    if (pathId) {
      const pathMembers = db
        .select({ id: schema.learningPathMember.id })
        .from(schema.learningPathMember)
        .where(eq(schema.learningPathMember.learningPathId, pathId));
      await db
        .delete(schema.learningPathMemberCourse)
        .where(inArray(schema.learningPathMemberCourse.learningPathMemberId, pathMembers));
      await db.delete(schema.learningPathMember).where(eq(schema.learningPathMember.learningPathId, pathId));
      await db.delete(schema.learningPathCourse).where(eq(schema.learningPathCourse.learningPathId, pathId));
      await db.delete(schema.learningPath).where(eq(schema.learningPath.id, pathId));
    }
    if (courseIds.length > 0) {
      await db.delete(schema.courseActivity).where(inArray(schema.courseActivity.courseId, courseIds));
      if (packageVersionIds.length > 0) {
        await db
          .delete(schema.contentPackageVersion)
          .where(inArray(schema.contentPackageVersion.id, packageVersionIds));
        await db.delete(schema.asset).where(inArray(schema.asset.id, assetIds));
      }
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    if (profileIds.length > 0) {
      await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
      await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
    }
  });

  it('ranks root items among the sections of a grouped course, and items by their own order in an ungrouped one', async () => {
    const stuck = await getStuckItems(pathId);
    const listedLessons = stuck.map((item) => item.itemId).sort();

    expect(listedLessons).toEqual([lessons.rootLessonFirst, lessons.ungrouped].sort());
    expect(stuck.every((item) => item.itemType === 'lesson' && item.stuckCount === 1)).toBe(true);
  });

  it('leaves out a learner whose first item is a SCORM activity in a section ahead of a root lesson', async () => {
    const stuck = await getStuckItems(pathId);

    expect(stuck.map((item) => item.itemId)).not.toContain(lessons.scormSectionFirst);
  });

  it('leaves out a learner who committed unfinished SCORM progress in the course recently', async () => {
    const stuck = await getStuckItems(pathId);

    expect(stuck.map((item) => item.itemId)).not.toContain(lessons.scormInProgress);
  });
});
