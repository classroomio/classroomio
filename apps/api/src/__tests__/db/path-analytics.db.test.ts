import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getAnalyticsScopeSummary, listAnalyticsScopeCourseIds, runAnalyticsQuery } from '@cio/db/queries/analytics';
import { getPathAnalyticsSummary, getPathCourseFunnelWithDropoff, getStuckItems } from '@cio/db/queries/learning-path';
import { ROLE } from '@cio/utils/constants';
import { ZAnalyticsQuerySpec } from '@cio/utils/validation/analytics';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type CourseKey = 'zulu' | 'mike' | 'alpha' | 'hidden' | 'bravo';
type StudentKey = 'finisher' | 'midway' | 'starter' | 'revoked' | 'deactivated' | 'removed';
type Row = Record<string, unknown>;

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

describe.skipIf(!shouldRun)('learning path analytics follow the path rules (database)', () => {
  const orgId = randomUUID();
  const siteName = `path-analytics-${orgId.slice(0, 8)}`;
  const courses = {} as Record<CourseKey, { id: string; groupId: string; pathCourseId: string }>;
  const students = {} as Record<StudentKey, { profileId: string; memberId: string }>;
  const lessons: Record<string, string> = {};
  let pathId = '';
  let activityId = '';

  const scope = () => ({ orgId, type: 'path' as const, id: pathId });

  const runPathQuery = async (spec: Record<string, unknown>): Promise<Row[]> => {
    const parsed = ZAnalyticsQuerySpec.parse({ dimensions: [], filters: [], sort: [], limit: 100, ...spec });
    const result = await runAnalyticsQuery(parsed, { scope: scope(), orderedItems: [] });

    return result.rows as Row[];
  };

  const byStudent = (rows: Row[]) => new Map(rows.map((row) => [row.student_id as string, row]));
  const byCourse = (rows: Row[]) => new Map(rows.map((row) => [row.course_id as string, row]));

  const createCourse = async (key: CourseKey, title: string, isPublished: boolean) => {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId: orgId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title, description: '', groupId: group.id, slug: `${siteName}-${key}`, isPublished, status: 'ACTIVE' })
      .returning();
    courses[key] = { id: course.id, groupId: group.id, pathCourseId: '' };
  };

  const addLesson = async (key: string, course: CourseKey, order: number, completionPolicy: string) => {
    const [lesson] = await db
      .insert(schema.lesson)
      .values({
        courseId: courses[course].id,
        title: `${key} lesson`,
        slug: `${siteName}-${key}`,
        order,
        completionPolicy
      })
      .returning();
    lessons[key] = lesson.id;
  };

  const addOverdueExercise = async (course: CourseKey) => {
    await db.insert(schema.exercise).values({
      courseId: courses[course].id,
      title: `${course} exercise`,
      slug: `${siteName}-${course}-exercise`,
      order: 9,
      dueBy: daysAgo(2).slice(0, 19)
    });
  };

  const createStudent = async (
    key: StudentKey,
    member: { status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'; completedAt?: string; removedAt?: string },
    orgStatus: 'ACTIVE' | 'DEACTIVATED' = 'ACTIVE'
  ) => {
    const email = `${key}-${siteName}@path-analytics.test`;
    const [user] = await db.insert(schema.user).values({ name: key, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: key, username: `${key}-${siteName}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: user.id, roleId: ROLE.STUDENT, verified: true, status: orgStatus });
    await db
      .insert(schema.groupmember)
      .values(
        Object.values(courses).map((course) => ({ groupId: course.groupId, profileId: user.id, roleId: ROLE.STUDENT }))
      );
    const [pathMember] = await db
      .insert(schema.learningPathMember)
      .values({
        learningPathId: pathId,
        profileId: user.id,
        roleId: ROLE.STUDENT,
        enrolledAt: daysAgo(60),
        status: member.status,
        completedAt: member.completedAt ?? null,
        removedAt: member.removedAt ?? null
      })
      .returning();
    students[key] = { profileId: user.id, memberId: pathMember.id };
  };

  const completeCourse = async (student: StudentKey, course: CourseKey, completedAt: string) => {
    await db
      .update(schema.groupmember)
      .set({ completedAt })
      .where(
        and(
          eq(schema.groupmember.groupId, courses[course].groupId),
          eq(schema.groupmember.profileId, students[student].profileId)
        )
      );
  };

  const cacheCourse = async (
    student: StudentKey,
    course: CourseKey,
    status: 'IN_PROGRESS' | 'COMPLETED',
    startedDaysAgo = 30
  ) => {
    await db.insert(schema.learningPathMemberCourse).values({
      learningPathMemberId: students[student].memberId,
      learningPathCourseId: courses[course].pathCourseId,
      status,
      startedAt: daysAgo(startedDaysAgo),
      completedAt: status === 'COMPLETED' ? daysAgo(startedDaysAgo - 1) : null
    });
  };

  const issueCertificate = async (student: StudentKey, status: 'valid' | 'revoked') => {
    await db.insert(schema.learningPathCertificateIssue).values({
      learningPathId: pathId,
      learningPathMemberId: students[student].memberId,
      profileId: students[student].profileId,
      certificateId: `${siteName}-${student}`,
      title: 'Path',
      status,
      revokedAt: status === 'revoked' ? daysAgo(1) : null
    });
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
    await db.insert(schema.organization).values({ id: orgId, name: `Path analytics ${siteName}`, siteName });

    await createCourse('zulu', 'Zulu', true);
    await createCourse('mike', 'Mike', true);
    await createCourse('alpha', 'Alpha', true);
    await createCourse('hidden', 'Hidden', false);
    await createCourse('bravo', 'Bravo', true);

    await addLesson('zulu-optional', 'zulu', 1, 'none');
    await addLesson('zulu-required', 'zulu', 2, 'manual');
    await addLesson('mike-optional', 'mike', 1, 'none');
    await addLesson('alpha-required', 'alpha', 2, 'manual');
    await addLesson('hidden-required', 'hidden', 1, 'manual');
    await addLesson('bravo-required', 'bravo', 1, 'manual');
    await addOverdueExercise('hidden');
    await addOverdueExercise('bravo');
    const [activity] = await db
      .insert(schema.courseActivity)
      .values({
        courseId: courses.alpha.id,
        kind: 'scorm',
        title: 'Alpha package',
        slug: `${siteName}-scorm`,
        order: 1
      })
      .returning();
    activityId = activity.id;

    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId: randomUUID().replace(/-/g, '').slice(0, 8),
        organizationId: orgId,
        name: `Path analytics ${siteName}`,
        description: '',
        sequentialUnlock: true
      })
      .returning();
    pathId = path.id;

    const pathCourses: Array<[CourseKey, number, string]> = [
      ['zulu', 1, daysAgo(90)],
      ['mike', 2, daysAgo(80)],
      ['alpha', 2, daysAgo(70)],
      ['hidden', 3, daysAgo(60)],
      ['bravo', 4, daysAgo(1)]
    ];
    for (const [key, order, addedAt] of pathCourses) {
      const [link] = await db
        .insert(schema.learningPathCourse)
        .values({ learningPathId: pathId, courseId: courses[key].id, order, addedAt })
        .returning();
      courses[key].pathCourseId = link.id;
    }

    await createStudent('finisher', { status: 'COMPLETED', completedAt: daysAgo(3) });
    await createStudent('midway', { status: 'IN_PROGRESS' });
    await createStudent('starter', { status: 'IN_PROGRESS' });
    await createStudent('revoked', { status: 'COMPLETED', completedAt: daysAgo(30) });
    await createStudent('deactivated', { status: 'COMPLETED', completedAt: daysAgo(5) }, 'DEACTIVATED');
    await createStudent('removed', { status: 'IN_PROGRESS', removedAt: daysAgo(2) });

    await completeCourse('finisher', 'zulu', daysAgo(10));
    await completeCourse('finisher', 'alpha', daysAgo(4));
    await completeCourse('midway', 'zulu', daysAgo(20));
    await completeCourse('revoked', 'zulu', daysAgo(40));
    await completeCourse('deactivated', 'zulu', daysAgo(40));
    await completeCourse('removed', 'zulu', daysAgo(40));

    await db.insert(schema.activityCompletion).values({
      activityId,
      profileId: students.midway.profileId,
      isComplete: true,
      completedAt: daysAgo(1),
      updatedAt: daysAgo(1)
    });

    await cacheCourse('finisher', 'zulu', 'COMPLETED');
    await cacheCourse('finisher', 'mike', 'COMPLETED');
    await cacheCourse('finisher', 'alpha', 'COMPLETED');
    await cacheCourse('finisher', 'bravo', 'IN_PROGRESS');
    await cacheCourse('midway', 'zulu', 'COMPLETED');
    await cacheCourse('midway', 'mike', 'COMPLETED');
    await cacheCourse('midway', 'alpha', 'IN_PROGRESS');
    await cacheCourse('starter', 'zulu', 'IN_PROGRESS');
    await cacheCourse('revoked', 'zulu', 'COMPLETED');
    await cacheCourse('deactivated', 'zulu', 'COMPLETED');
    await cacheCourse('deactivated', 'alpha', 'IN_PROGRESS');
    await cacheCourse('removed', 'zulu', 'COMPLETED');

    await issueCertificate('finisher', 'valid');
    await issueCertificate('revoked', 'revoked');
    await issueCertificate('deactivated', 'valid');
  });

  afterAll(async () => {
    const profileIds = Object.values(students).map((student) => student.profileId);
    const courseIds = Object.values(courses).map((course) => course.id);
    const groupIds = Object.values(courses).map((course) => course.groupId);

    if (activityId) {
      await db.delete(schema.activityCompletion).where(eq(schema.activityCompletion.activityId, activityId));
      await db.delete(schema.courseActivity).where(eq(schema.courseActivity.id, activityId));
    }
    if (pathId) {
      await db
        .delete(schema.learningPathCertificateIssue)
        .where(eq(schema.learningPathCertificateIssue.learningPathId, pathId));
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
      await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courseIds));
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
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

  describe('analytics engine, path scope', () => {
    it('covers only the published courses and lists them in path order for the course picker', async () => {
      const summary = await getAnalyticsScopeSummary(scope());
      const courseIds = await listAnalyticsScopeCourseIds(scope());

      expect(summary.courses.map((course) => course.title)).toEqual(['Zulu', 'Mike', 'Alpha', 'Bravo']);
      expect(courseIds).not.toContain(courses.hidden.id);
      expect(courseIds).toHaveLength(4);
      expect(summary.studentCount).toBe(4);
    });

    it('works out progress, courses, completion and certificates from the path', async () => {
      const rows = byStudent(
        await runPathQuery({
          source: 'student',
          dimensions: ['student'],
          measures: [
            { metric: 'overall_progress_pct', agg: 'value' },
            { metric: 'courses_total', agg: 'value' },
            { metric: 'courses_completed', agg: 'value' },
            { metric: 'certificates', agg: 'value' },
            { metric: 'is_completed_all', agg: 'value' },
            { metric: 'status', agg: 'value' }
          ]
        })
      );
      const values = (key: StudentKey) => {
        const row = rows.get(students[key].profileId);

        return row
          ? [
              row.overall_progress_pct__value,
              row.courses_total__value,
              row.courses_completed__value,
              row.certificates__value,
              row.is_completed_all__value,
              row.status__value
            ]
          : null;
      };

      expect(values('finisher')).toEqual([100, 4, 3, 1, true, 'completed']);
      expect(values('midway')).toEqual([50, 4, 2, 0, false, 'at_risk']);
      expect(values('starter')).toEqual([0, 4, 0, 0, false, 'at_risk']);
      expect(values('revoked')).toEqual([100, 4, 2, 0, true, 'completed']);
      expect(rows.has(students.deactivated.profileId)).toBe(false);
      expect(rows.has(students.removed.profileId)).toBe(false);
    });

    it('counts a course done by the path rules, an empty course once reached, and SCORM in course progress', async () => {
      const rows = byCourse(
        await runPathQuery({
          source: 'student_course',
          dimensions: ['course'],
          measures: [
            { metric: 'rows', agg: 'count' },
            { metric: 'is_completed', agg: 'count_if' }
          ]
        })
      );
      const midwayAlpha = await runPathQuery({
        source: 'student_course',
        dimensions: ['course'],
        measures: [{ metric: 'progress_pct', agg: 'avg' }],
        filters: [
          { field: 'course', op: 'eq', value: courses.alpha.id },
          { field: 'student', op: 'eq', value: students.midway.profileId }
        ]
      });

      expect([...rows.keys()]).not.toContain(courses.hidden.id);
      expect(rows.get(courses.zulu.id)?.is_completed__count_if).toBe(3);
      expect(rows.get(courses.mike.id)?.is_completed__count_if).toBe(3);
      expect(rows.get(courses.alpha.id)?.is_completed__count_if).toBe(1);
      expect(rows.get(courses.bravo.id)?.is_completed__count_if).toBe(0);
      expect(midwayAlpha[0]?.progress_pct__avg).toBe(50);
    });

    it('keeps a finished student completed after a course is added, and never counts them as needing attention', async () => {
      const [attention] = await runPathQuery({
        source: 'student',
        filters: [{ field: 'is_completed_all', op: 'is_false' }],
        measures: [
          { metric: 'is_inactive', agg: 'count_if' },
          { metric: 'is_overdue', agg: 'count_if' }
        ]
      });
      const [completed] = await runPathQuery({
        source: 'student',
        range: '7d',
        measures: [
          { metric: 'is_completed_all', agg: 'count_if' },
          { metric: 'completed_all_in_period', agg: 'count_if' },
          { metric: 'certificates', agg: 'sum' }
        ]
      });

      expect(attention?.is_inactive__count_if).toBe(2);
      expect(attention?.is_overdue__count_if).toBe(2);
      expect(completed?.is_completed_all__count_if).toBe(2);
      expect(completed?.completed_all_in_period__count_if).toBe(1);
      expect(completed?.certificates__sum).toBe(1);
    });

    it('lists overdue work from published courses only, including a finished student', async () => {
      const rows = await runPathQuery({
        source: 'overdue_item',
        dimensions: ['item', 'student'],
        measures: [{ metric: 'title', agg: 'value' }]
      });
      const titles = new Set(rows.map((row) => row.title__value));
      const overdueStudents = new Set(rows.map((row) => row.student_id));

      expect(titles).toEqual(new Set(['bravo exercise']));
      expect(overdueStudents.has(students.finisher.profileId)).toBe(true);
      expect(overdueStudents.size).toBe(4);
    });
  });

  describe('path summary, course funnel and stuck items', () => {
    it('leaves deactivated and removed members out of the summary', async () => {
      const summary = await getPathAnalyticsSummary(pathId);

      expect(summary.enrolled).toBe(4);
      expect(summary.completedCount).toBe(2);
      expect(summary.completionRate).toBe(50);
    });

    it('lists published courses in path order and counts only active students and valid certificates', async () => {
      const funnel = await getPathCourseFunnelWithDropoff(pathId);

      expect(funnel.map((row) => row.courseId)).toEqual([
        courses.zulu.id,
        courses.mike.id,
        courses.alpha.id,
        courses.bravo.id
      ]);
      expect(funnel.map((row) => [row.completedCount, row.inProgressCount])).toEqual([
        [3, 1],
        [2, 0],
        [1, 1],
        [0, 1]
      ]);
      expect(funnel.at(-1)?.certificatesAwarded).toBe(1);
    });

    it('skips optional items, finished, deactivated and SCORM-active learners when finding blockers', async () => {
      const stuck = await getStuckItems(pathId);

      expect(stuck).toEqual([
        {
          itemType: 'lesson',
          itemId: lessons['zulu-required'],
          itemTitle: 'zulu-required lesson',
          courseTitle: 'Zulu',
          stuckCount: 1
        }
      ]);
    });
  });
});
