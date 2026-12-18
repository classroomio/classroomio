import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import type { TCourseImportDraftCreate } from '@cio/utils/validation/course-import';

const { createCourseImportDraftService } = await import('@api/services/course-import/course-import');
const { updatePublicApiCourseStructureService } = await import('@api/services/v1/courses/course');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

const buildRequest = (idempotencyKey: string, title: string): TCourseImportDraftCreate => ({
  sourceType: 'course',
  idempotencyKey,
  summary: { origin: 'test' },
  draft: {
    warnings: [],
    tags: [],
    course: { title, description: 'Idempotency coverage', type: 'SELF_PACED', locale: 'en' },
    sections: [],
    lessons: [],
    lessonLanguages: []
  }
});

describe('course import idempotency keys (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgId = randomUUID();
  const profileId = randomUUID();
  const groupIds: string[] = [];
  const courseIds: string[] = [];

  const createCourse = async (title: string) => {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId: orgId }).returning();
    groupIds.push(group.id);
    const [course] = await db
      .insert(schema.course)
      .values({ title, description: '', groupId: group.id, slug: `${title}-${runId}` })
      .returning();
    courseIds.push(course.id);

    return course.id;
  };

  const draftsWithKey = (key: string) =>
    db.select().from(schema.courseImportDraft).where(eq(schema.courseImportDraft.idempotencyKey, key));

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: 'idempotency', siteName: `idempotency-${runId}` });
    await db.insert(schema.user).values({ id: profileId, name: 'Importer', email: `importer-${runId}@idem.test` });
    await db.insert(schema.profile).values({
      id: profileId,
      fullname: 'Importer',
      username: `importer-${runId}`,
      email: `importer-${runId}@idem.test`
    });
  });

  afterAll(async () => {
    await db.delete(schema.courseImportDraft).where(eq(schema.courseImportDraft.organizationId, orgId));
    if (courseIds.length) await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    if (groupIds.length) await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(eq(schema.profile.id, profileId));
    await db.delete(schema.user).where(eq(schema.user.id, profileId));
  });

  it('returns the first draft when the same request is repeated', async () => {
    const key = `same-${runId}`;
    const first = await createCourseImportDraftService(orgId, profileId, buildRequest(key, 'Course A'));
    const second = await createCourseImportDraftService(orgId, profileId, buildRequest(key, 'Course A'));

    expect(second.id).toBe(first.id);
    expect(await draftsWithKey(key)).toHaveLength(1);
  });

  it('refuses a different request under the same key with 409', async () => {
    const key = `changed-${runId}`;
    await createCourseImportDraftService(orgId, profileId, buildRequest(key, 'Course A'));

    await expect(createCourseImportDraftService(orgId, profileId, buildRequest(key, 'Course B'))).rejects.toMatchObject(
      { statusCode: 409, code: 'IDEMPOTENCY_KEY_REUSED' }
    );

    const drafts = await draftsWithKey(key);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.title).toBe('Course A');
  });

  it('refuses a structure replay aimed at another course before changing it', async () => {
    const key = `other-course-${runId}`;
    const firstCourseId = await createCourse('first-course');
    const secondCourseId = await createCourse('second-course');
    const request = buildRequest(key, 'Synced title');

    await createCourseImportDraftService(orgId, profileId, {
      ...request,
      summary: { sourceCourseId: firstCourseId, syncMode: 'merge' },
      sourceArtifacts: [{ type: 'course', courseId: firstCourseId, label: 'Synced title' }]
    });

    await expect(
      updatePublicApiCourseStructureService(
        orgId,
        profileId,
        { courseId: secondCourseId },
        { mode: 'merge', idempotencyKey: key, draft: request.draft }
      )
    ).rejects.toMatchObject({ statusCode: 409, code: 'IDEMPOTENCY_KEY_REUSED' });

    const [secondCourse] = await db.select().from(schema.course).where(eq(schema.course.id, secondCourseId));
    expect(secondCourse!.title).toBe('second-course');
  });

  it('keeps returning drafts stored before request hashes were kept', async () => {
    const key = `legacy-${runId}`;
    const [legacy] = await db
      .insert(schema.courseImportDraft)
      .values({
        organizationId: orgId,
        createdByProfileId: profileId,
        sourceType: 'course',
        status: 'DRAFT',
        title: 'Legacy',
        locale: 'en',
        idempotencyKey: key,
        draft: buildRequest(key, 'Legacy').draft
      })
      .returning();

    const replay = await createCourseImportDraftService(orgId, profileId, buildRequest(key, 'Course B'));

    expect(replay.id).toBe(legacy!.id);
  });
});
