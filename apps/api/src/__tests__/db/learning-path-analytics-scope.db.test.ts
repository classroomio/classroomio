import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { listAnalyticsScopeCourseIds, runAnalyticsQuery } from '@cio/db/queries/analytics';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import { ZAnalyticsQuerySpec } from '@cio/utils/validation/analytics';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('learning path analytics scope (database)', () => {
  const orgId = randomUUID();
  const pathId = randomUUID();
  const otherPathId = randomUUID();
  const studentId = randomUUID();
  const suffix = orgId.slice(0, 8);
  const courseIds = { visible: '', hidden: '', unpublished: '' };
  let groupId = '';

  const overdueSpec = ZAnalyticsQuerySpec.parse({
    source: 'overdue_item',
    dimensions: ['student', 'overdue_kind'],
    measures: [
      { metric: 'rows', agg: 'count' },
      { metric: 'title', agg: 'value' },
      { metric: 'course_titles', agg: 'value' }
    ],
    filters: [],
    sort: [],
    limit: 100,
    page: 1
  });

  async function createCourse(title: string, isPublished: boolean) {
    const [course] = await db
      .insert(schema.course)
      .values({ title, description: '', groupId, slug: `${title}-${suffix}`, isPublished, status: 'ACTIVE' })
      .returning();

    return course.id;
  }

  async function createPath(id: string, name: string) {
    await db.insert(schema.learningPath).values({
      id,
      publicId: id.slice(0, 8),
      organizationId: orgId,
      name,
      slug: `${name}-${suffix}`,
      description: ''
    });
    const [member] = await db
      .insert(schema.learningPathMember)
      .values({ learningPathId: id, profileId: studentId, roleId: ROLE.STUDENT })
      .returning();

    return member.id;
  }

  async function addOverdueCourse(
    memberId: string,
    learningPathId: string,
    courseId: string,
    order: number,
    isActive = true
  ) {
    const [link] = await db
      .insert(schema.learningPathCourse)
      .values({ learningPathId, courseId, order, isActive })
      .returning();
    const dueAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await db
      .insert(schema.learningPathMemberCourse)
      .values({ learningPathMemberId: memberId, learningPathCourseId: link.id, status: 'IN_PROGRESS', dueAt });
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
    await db
      .insert(schema.organization)
      .values({ id: orgId, name: `Path analytics ${suffix}`, siteName: `path-analytics-${suffix}` });
    const [group] = await db.insert(schema.group).values({ name: 'Path analytics', organizationId: orgId }).returning();
    groupId = group.id;
    courseIds.visible = await createCourse('visible', true);
    courseIds.hidden = await createCourse('hidden', true);
    courseIds.unpublished = await createCourse('unpublished', false);

    const email = `student-${suffix}@path-analytics.test`;
    await db.insert(schema.user).values({ id: studentId, name: 'Student', email, emailVerified: true });
    await db
      .insert(schema.profile)
      .values({ id: studentId, fullname: 'Student', username: `student-${suffix}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: studentId, roleId: ROLE.STUDENT, email, status: 'ACTIVE' });
    await db.insert(schema.groupmember).values({ groupId, profileId: studentId, roleId: ROLE.STUDENT, email });

    const memberId = await createPath(pathId, 'Onboarding');
    const otherMemberId = await createPath(otherPathId, 'Leadership');
    await addOverdueCourse(memberId, pathId, courseIds.visible, 1);
    await addOverdueCourse(memberId, pathId, courseIds.hidden, 2, false);
    await addOverdueCourse(memberId, pathId, courseIds.unpublished, 3);
    await addOverdueCourse(otherMemberId, otherPathId, courseIds.visible, 1);
  });

  afterAll(async () => {
    const pathIds = [pathId, otherPathId];
    const members = await db
      .select({ id: schema.learningPathMember.id })
      .from(schema.learningPathMember)
      .where(inArray(schema.learningPathMember.learningPathId, pathIds));
    const memberIds = members.map((member) => member.id);
    await db
      .delete(schema.learningPathMemberCourse)
      .where(inArray(schema.learningPathMemberCourse.learningPathMemberId, memberIds));
    await db.delete(schema.learningPathMember).where(inArray(schema.learningPathMember.id, memberIds));
    await db.delete(schema.learningPathCourse).where(inArray(schema.learningPathCourse.learningPathId, pathIds));
    await db.delete(schema.learningPath).where(inArray(schema.learningPath.id, pathIds));
    await db.delete(schema.groupmember).where(eq(schema.groupmember.groupId, groupId));
    await db.delete(schema.course).where(inArray(schema.course.id, Object.values(courseIds)));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(eq(schema.profile.id, studentId));
    await db.delete(schema.user).where(eq(schema.user.id, studentId));
  });

  it('scopes a path to the courses learners see, leaving out hidden and unpublished ones', async () => {
    const scopeCourseIds = await listAnalyticsScopeCourseIds({ orgId, type: 'path', id: pathId });

    expect(scopeCourseIds).toEqual([courseIds.visible]);
  });

  it("counts the path's own past-due courses as overdue items of kind path", async () => {
    const result = await runAnalyticsQuery(overdueSpec, {
      scope: { orgId, type: 'path', id: pathId },
      orderedItems: []
    });
    const rows = result.rows as Array<Record<string, unknown>>;

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      overdue_kind_id: 'path',
      rows__count: 1,
      title__value: 'Onboarding',
      course_titles__value: 'visible'
    });
  });

  it("counts every path's past-due courses in the organization scope", async () => {
    const result = await runAnalyticsQuery(overdueSpec, { scope: { orgId, type: 'org', id: orgId }, orderedItems: [] });
    const rows = result.rows as Array<Record<string, unknown>>;

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ overdue_kind_id: 'path', rows__count: 2 });
  });
});
