import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { runAnalyticsQuery } from '@cio/db/queries/analytics';
import { ROLE } from '@cio/utils/constants';
import { ZAnalyticsQuerySpec } from '@cio/utils/validation/analytics';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type CourseKey = 'empty' | 'unfinished' | 'first' | 'compliance';
type StudentKey =
  | 'early'
  | 'late'
  | 'lapsed'
  | 'renewed'
  | 'grantedRecently'
  | 'grantedEarly'
  | 'grantRevoked'
  | 'waivedEarly'
  | 'waivedRecently'
  | 'waivedBeforeEmpty';
type PathKey = 'freeOrder' | 'sequential' | 'compliance' | 'recentlyAdded' | 'sequentialCompliance' | 'sequentialGrant';
type Row = Record<string, unknown>;

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

describe.skipIf(!shouldRun)('learning path analytics at the period start (database)', () => {
  const orgId = randomUUID();
  const siteName = `path-period-${orgId.slice(0, 8)}`;
  const courses = {} as Record<CourseKey, { id: string; groupId: string }>;
  const students = {} as Record<StudentKey, string>;
  const paths = {} as Record<PathKey, string>;
  const groupMemberIds = new Map<string, string>();

  const runPathQuery = async (path: PathKey, spec: Record<string, unknown>): Promise<Row[]> => {
    const parsed = ZAnalyticsQuerySpec.parse({ dimensions: [], filters: [], sort: [], limit: 100, ...spec });
    const scope = { orgId, type: 'path' as const, id: paths[path] };
    const result = await runAnalyticsQuery(parsed, { scope, orderedItems: [] });

    return result.rows as Row[];
  };

  const studentProgress = async (path: PathKey, student: StudentKey) => {
    const rows = await runPathQuery(path, {
      source: 'student',
      dimensions: ['student'],
      measures: [
        { metric: 'overall_progress_pct', agg: 'value' },
        { metric: 'overall_progress_pct_at_period_start', agg: 'value' }
      ],
      filters: [{ field: 'student', op: 'eq', value: students[student] }]
    });
    const [row] = rows;

    return [row?.overall_progress_pct__value, row?.overall_progress_pct_at_period_start__value];
  };

  const createCourse = async (key: CourseKey, type: 'SELF_PACED' | 'COMPLIANCE' = 'SELF_PACED') => {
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
        type
      })
      .returning();
    courses[key] = { id: course.id, groupId: group.id };
    if (key === 'empty') return;

    await db
      .insert(schema.lesson)
      .values({ courseId: course.id, title: `${key} lesson`, slug: `${siteName}-${key}-lesson`, order: 1 });
  };

  const createPath = async (
    key: PathKey,
    sequentialUnlock: boolean,
    courseKeys: CourseKey[],
    addedDaysAgo: Partial<Record<CourseKey, number>> = {}
  ) => {
    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId: randomUUID().replace(/-/g, '').slice(0, 8),
        organizationId: orgId,
        name: `${key} ${siteName}`,
        description: '',
        isPublished: false,
        sequentialUnlock
      })
      .returning();
    paths[key] = path.id;
    await db.insert(schema.learningPathCourse).values(
      courseKeys.map((course, index) => ({
        learningPathId: path.id,
        courseId: courses[course].id,
        order: index,
        addedAt: daysAgo(addedDaysAgo[course] ?? 90)
      }))
    );
  };

  const createStudent = async (key: StudentKey, pathKeys: PathKey[]) => {
    const email = `${key}-${siteName}@path-period.test`;
    const [user] = await db.insert(schema.user).values({ name: key, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: key, username: `${key}-${siteName}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: user.id, roleId: ROLE.STUDENT, verified: true, status: 'ACTIVE' });
    const memberRows = Object.entries(courses).map(([, course]) => ({
      groupId: course.groupId,
      profileId: user.id,
      roleId: ROLE.STUDENT
    }));
    const groupMembers = await db.insert(schema.groupmember).values(memberRows).returning();
    for (const member of groupMembers) {
      groupMemberIds.set(`${user.id}:${member.groupId}`, member.id);
    }
    await db.insert(schema.learningPathMember).values(
      pathKeys.map((path) => ({
        learningPathId: paths[path],
        profileId: user.id,
        roleId: ROLE.STUDENT,
        enrolledAt: daysAgo(60),
        status: 'IN_PROGRESS' as const
      }))
    );
    students[key] = user.id;
  };

  const completeCourse = async (student: StudentKey, course: CourseKey, completedAt: string) => {
    const groupMemberId = groupMemberIds.get(`${students[student]}:${courses[course].groupId}`)!;
    await db.update(schema.groupmember).set({ completedAt }).where(eq(schema.groupmember.id, groupMemberId));
  };

  const addComplianceCycle = async (
    student: StudentKey,
    cycleNumber: number,
    cycle: { completedAt: string; validUntil: string }
  ) => {
    const groupMemberId = groupMemberIds.get(`${students[student]}:${courses.compliance.groupId}`)!;
    await db.insert(schema.courseCompletionRecord).values({
      courseId: courses.compliance.id,
      groupMemberId,
      profileId: students[student],
      cycleNumber,
      status: 'compliant',
      dueDate: cycle.completedAt,
      completedAt: cycle.completedAt,
      validUntil: cycle.validUntil,
      createdAt: cycle.completedAt,
      updatedAt: cycle.completedAt
    });
  };

  const waiveComplianceCycle = async (student: StudentKey, waiver: { waivedAt: string; updatedAt: string }) => {
    const groupMemberId = groupMemberIds.get(`${students[student]}:${courses.compliance.groupId}`)!;
    await db.insert(schema.courseCompletionRecord).values({
      courseId: courses.compliance.id,
      groupMemberId,
      profileId: students[student],
      cycleNumber: 1,
      status: 'waived',
      dueDate: daysAgo(-30),
      waivedAt: waiver.waivedAt,
      createdAt: daysAgo(60),
      updatedAt: waiver.updatedAt
    });
  };

  const grantCourse = async (
    student: StudentKey,
    course: CourseKey,
    grant: { grantedAt: string; revokedAt?: string; source?: 'SELF_ENROLL' | 'COHORT' }
  ) => {
    const groupMemberId = groupMemberIds.get(`${students[student]}:${courses[course].groupId}`)!;
    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: groupMemberId,
      courseId: courses[course].id,
      profileId: students[student],
      source: grant.source ?? 'SELF_ENROLL',
      grantedAt: grant.grantedAt,
      revokedAt: grant.revokedAt ?? null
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
    await db.insert(schema.organization).values({ id: orgId, name: `Path period ${siteName}`, siteName });

    await createCourse('empty');
    await createCourse('unfinished');
    await createCourse('first');
    await createCourse('compliance', 'COMPLIANCE');

    await createPath('freeOrder', false, ['empty', 'unfinished']);
    await createPath('sequential', true, ['first', 'empty', 'unfinished']);
    await createPath('compliance', false, ['compliance', 'unfinished']);
    await createPath('recentlyAdded', true, ['first', 'empty', 'unfinished'], { empty: 2 });
    await createPath('sequentialCompliance', true, ['compliance', 'empty', 'unfinished']);
    await createPath('sequentialGrant', true, ['unfinished', 'empty', 'first']);

    await createStudent('early', ['freeOrder', 'sequential', 'recentlyAdded']);
    await createStudent('late', ['sequential']);
    await createStudent('lapsed', ['compliance', 'sequentialCompliance']);
    await createStudent('renewed', ['compliance', 'sequentialCompliance']);
    await createStudent('grantedRecently', ['sequentialGrant']);
    await createStudent('grantedEarly', ['sequentialGrant']);
    await createStudent('grantRevoked', ['sequentialGrant']);
    await createStudent('waivedEarly', ['compliance']);
    await createStudent('waivedRecently', ['compliance']);
    await createStudent('waivedBeforeEmpty', ['sequentialCompliance']);

    await completeCourse('early', 'first', daysAgo(20));
    await completeCourse('late', 'first', daysAgo(2));
    await addComplianceCycle('lapsed', 1, { completedAt: daysAgo(30), validUntil: daysAgo(2) });
    await addComplianceCycle('renewed', 1, { completedAt: daysAgo(365), validUntil: daysAgo(1) });
    await addComplianceCycle('renewed', 2, { completedAt: daysAgo(2), validUntil: daysAgo(-363) });
    await grantCourse('grantedRecently', 'empty', { grantedAt: daysAgo(1) });
    await grantCourse('grantedEarly', 'empty', { grantedAt: daysAgo(30) });
    await grantCourse('grantRevoked', 'empty', { grantedAt: daysAgo(20), revokedAt: daysAgo(2), source: 'COHORT' });
    await waiveComplianceCycle('waivedEarly', { waivedAt: daysAgo(30), updatedAt: daysAgo(1) });
    await waiveComplianceCycle('waivedRecently', { waivedAt: daysAgo(1), updatedAt: daysAgo(1) });
    await waiveComplianceCycle('waivedBeforeEmpty', { waivedAt: daysAgo(3), updatedAt: daysAgo(3) });
  });

  afterAll(async () => {
    const profileIds = Object.values(students);
    const courseIds = Object.values(courses).map((course) => course.id);
    const groupIds = Object.values(courses).map((course) => course.groupId);
    const pathIds = Object.values(paths);

    if (pathIds.length > 0) {
      await db.delete(schema.learningPathMember).where(inArray(schema.learningPathMember.learningPathId, pathIds));
      await db.delete(schema.learningPathCourse).where(inArray(schema.learningPathCourse.learningPathId, pathIds));
      await db.delete(schema.learningPath).where(inArray(schema.learningPath.id, pathIds));
    }
    if (courseIds.length > 0) {
      await db.delete(schema.courseCompletionRecord).where(inArray(schema.courseCompletionRecord.courseId, courseIds));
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

  it('counts an empty course in a free-order path as done from enrollment, not as progress gained this period', async () => {
    const [emptyCourse] = await runPathQuery('freeOrder', {
      source: 'student_course',
      dimensions: ['course'],
      measures: [
        { metric: 'progress_pct', agg: 'avg' },
        { metric: 'progress_pct_at_period_start', agg: 'avg' }
      ],
      filters: [
        { field: 'course', op: 'eq', value: courses.empty.id },
        { field: 'student', op: 'eq', value: students.early }
      ]
    });

    expect(await studentProgress('freeOrder', 'early')).toEqual([50, 50]);
    expect(emptyCourse?.progress_pct__avg).toBe(100);
    expect(emptyCourse?.progress_pct_at_period_start__avg).toBe(100);
  });

  it('counts an empty course in a sequential path as done from when the course before it was completed', async () => {
    expect(await studentProgress('sequential', 'early')).toEqual([67, 67]);
    expect(await studentProgress('sequential', 'late')).toEqual([67, 0]);
  });

  it('does not count an empty course as done before it was added to the path', async () => {
    expect(await studentProgress('recentlyAdded', 'early')).toEqual([67, 33]);
  });

  it('counts a compliance course whose cycle lapsed during the period as done at the period start', async () => {
    expect(await studentProgress('compliance', 'lapsed')).toEqual([0, 50]);
  });

  it('counts a compliance course renewed during the period from the cycle in force at the period start', async () => {
    expect(await studentProgress('compliance', 'renewed')).toEqual([50, 50]);
  });

  it('reads whether the courses before an empty course were complete at the period start, not now', async () => {
    expect(await studentProgress('sequentialCompliance', 'lapsed')).toEqual([0, 67]);
    expect(await studentProgress('sequentialCompliance', 'renewed')).toEqual([67, 67]);
  });

  it('counts an empty course held outside the path as reached from when that enrollment was given', async () => {
    expect(await studentProgress('sequentialGrant', 'grantedRecently')).toEqual([33, 0]);
    expect(await studentProgress('sequentialGrant', 'grantedEarly')).toEqual([33, 33]);
  });

  it('counts an empty course as reached at the period start through an outside enrollment revoked since', async () => {
    expect(await studentProgress('sequentialGrant', 'grantRevoked')).toEqual([0, 33]);
  });

  it('counts a waived compliance course as done at the period start from when it was waived, not last edited', async () => {
    expect(await studentProgress('compliance', 'waivedEarly')).toEqual([50, 50]);
    expect(await studentProgress('compliance', 'waivedRecently')).toEqual([50, 0]);
  });

  it('dates an empty course after a waived compliance course from the waiver, not the path enrollment', async () => {
    const [emptyCourse] = await runPathQuery('sequentialCompliance', {
      source: 'student_course',
      dimensions: ['course'],
      measures: [{ metric: 'completed_in_period', agg: 'count_if' }],
      filters: [
        { field: 'course', op: 'eq', value: courses.empty.id },
        { field: 'student', op: 'eq', value: students.waivedBeforeEmpty }
      ]
    });

    expect(emptyCourse?.completed_in_period__count_if).toBe(1);
  });
});
