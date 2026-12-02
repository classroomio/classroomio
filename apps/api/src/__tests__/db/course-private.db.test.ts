import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  countPublishedCoursesBySiteName,
  getExploreCourses,
  getOrgCourses,
  getPrivateCourseIds,
  getPublishedCoursesBySiteName
} from '@cio/db/queries/course';
import * as schema from '@cio/db/schema';
import { COURSE_STATUS_MERGED } from '@cio/utils/constants/course-merge';
import { updateCourse } from '@cio/core/services/course/course';

import { getCourseLandingPage } from '@api/services/course/landing-page';
import { getMergedCourseRedirect } from '@api/services/course/merge';
import { enrollInCourse } from '@api/services/course/invite';
import { AppError } from '@api/utils/errors';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('private courses (database)', () => {
  const orgId = randomUUID();
  const siteName = `private-${orgId.slice(0, 8)}`;
  let publicCourseId: string;
  let privateCourseId: string;
  let publicTypeCourseId: string;
  let privateDraftCourseId: string;

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Private test ${siteName}`, siteName });
    const [group] = await db.insert(schema.group).values({ name: 'Private test', organizationId: orgId }).returning();

    async function insertCourse(title: string, values: Partial<typeof schema.course.$inferInsert>) {
      const [row] = await db
        .insert(schema.course)
        .values({
          title,
          description: '',
          groupId: group.id,
          slug: `${siteName}-${title.toLowerCase().replace(/\s+/g, '-')}`,
          isPublished: true,
          status: 'ACTIVE',
          ...values
        })
        .returning();

      return row.id;
    }

    publicCourseId = await insertCourse('Open course', {});
    privateCourseId = await insertCourse('Hidden course', { isPrivate: true });
    publicTypeCourseId = await insertCourse('Public type course', { type: 'PUBLIC' });
    privateDraftCourseId = await insertCourse('Private draft course', { isPrivate: true, isPublished: false });
  });

  afterAll(async () => {
    await db.delete(schema.course).where(eq(schema.course.slug, `${siteName}-open-course`));
    await db.delete(schema.course).where(eq(schema.course.slug, `${siteName}-hidden-course`));
    await db.delete(schema.course).where(eq(schema.course.slug, `${siteName}-public-type-course`));
    await db.delete(schema.course).where(eq(schema.course.slug, `${siteName}-private-draft-course`));
    await db.delete(schema.group).where(eq(schema.group.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
  });

  it('leaves private courses out of the org landing page catalog and its count', async () => {
    const courses = await getPublishedCoursesBySiteName(siteName);
    const total = await countPublishedCoursesBySiteName(siteName);
    const ids = courses.map((course) => course.id);

    expect(ids).toContain(publicCourseId);
    expect(ids).not.toContain(privateCourseId);
    expect(total).toBe(courses.length);
  });

  it('leaves private courses out of the student explore list', async () => {
    const result = await getExploreCourses({ orgId, profileId: randomUUID() });
    const ids = result.data.map((course) => course.id);

    expect(ids).toContain(publicCourseId);
    expect(ids).not.toContain(privateCourseId);
  });

  it('still lists private courses for staff and filters them with the private status', async () => {
    const all = await getOrgCourses({ orgId });
    const onlyPrivate = await getOrgCourses({ orgId, publishedStatus: 'private' });

    expect(all.items.map((course) => course.id)).toContain(privateCourseId);
    expect(onlyPrivate.items.map((course) => course.id).sort()).toEqual([privateCourseId, privateDraftCourseId].sort());
  });

  it('reports which of the given courses are private', async () => {
    const privateIds = await getPrivateCourseIds([publicCourseId, privateCourseId, publicTypeCourseId]);

    expect(privateIds).toEqual([privateCourseId]);
    await expect(getPrivateCourseIds([])).resolves.toEqual([]);
  });

  it('rejects self-enrollment into a private course', async () => {
    await expect(
      enrollInCourse(privateCourseId, { id: randomUUID(), email: 'student@example.com' } as never, {})
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('returns not found for the landing page of a private course', async () => {
    await expect(getCourseLandingPage(`${siteName}-hidden-course`)).rejects.toBeInstanceOf(AppError);
    await expect(getCourseLandingPage(`${siteName}-open-course`)).resolves.toBeDefined();
  });

  it('does not redirect a merged copy to a private course', async () => {
    const [group] = await db.select().from(schema.group).where(eq(schema.group.organizationId, orgId)).limit(1);
    const copies = await db
      .insert(schema.course)
      .values([
        {
          title: 'Merged into open',
          description: '',
          groupId: group.id,
          slug: `${siteName}-merged-into-open`,
          status: COURSE_STATUS_MERGED,
          mergedIntoCourseId: publicCourseId
        },
        {
          title: 'Merged into hidden',
          description: '',
          groupId: group.id,
          slug: `${siteName}-merged-into-hidden`,
          status: COURSE_STATUS_MERGED,
          mergedIntoCourseId: privateCourseId
        }
      ])
      .returning({ id: schema.course.id });

    try {
      await expect(getMergedCourseRedirect(`${siteName}-merged-into-open`)).resolves.toEqual({
        slug: `${siteName}-open-course`
      });
      await expect(getMergedCourseRedirect(`${siteName}-merged-into-hidden`)).resolves.toBeNull();
    } finally {
      const copyIds = copies.map((copy) => copy.id);
      await db.delete(schema.course).where(inArray(schema.course.id, copyIds));
    }
  });

  it('turns self-enrollment off when a course becomes private', async () => {
    const result = await updateCourse(publicCourseId, { isPrivate: true });
    const [row] = await db.select().from(schema.course).where(eq(schema.course.id, publicCourseId));

    expect(result).toBeDefined();
    expect(row.isPrivate).toBe(true);
    expect(row.metadata?.allowSelfEnrollment).toBe(false);

    await db.update(schema.course).set({ isPrivate: false, metadata: {} }).where(eq(schema.course.id, publicCourseId));
  });

  it('refuses to make a PUBLIC-type course private', async () => {
    await expect(updateCourse(publicTypeCourseId, { isPrivate: true })).rejects.toMatchObject({ statusCode: 400 });
  });
});
