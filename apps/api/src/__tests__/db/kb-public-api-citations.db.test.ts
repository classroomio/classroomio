import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { createOrganization, createOrganizationMember } from '@cio/db/queries/organization';
import { getKbPageFingerprints, upsertKbPageCitation } from '@cio/db/queries/kb';
import { ROLE } from '@cio/utils/constants';
import {
  citePublicApiKbPageInLessonService,
  confirmPublicApiKbPageLessonsService,
  createPublicApiLessonFromKbPageService,
  listPublicApiKbPageLessonsService,
  listPublicApiLessonKbCitationsService,
  markPublicApiLessonKbCitationReviewedService,
  removePublicApiLessonKbCitationService
} from '@api/services/v1/kb';

vi.mock('@api/services/jobs/email-jobs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@api/services/jobs/email-jobs')>();

  return { ...actual, enqueueTransactionalEmail: vi.fn(async () => ({ jobIds: [] })) };
});

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

async function expectStatus(promise: Promise<unknown>, status: number) {
  await expect(promise).rejects.toMatchObject({ statusCode: status });
}

describe.skipIf(!shouldRun)('Knowledge Base citations public API (database)', () => {
  const suffix = `${Date.now()}`;
  const profileIds: string[] = [];
  const organizationIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds: string[] = [];

  let orgId = '';
  let otherOrgId = '';
  let kbPageId = '';
  let blockId = '';
  let adminId = '';
  let tutorAId = '';
  let tutorBId = '';
  let studentId = '';
  let outsiderId = '';
  let courseA = { id: '', lessonId: '', sectionId: '' };
  let courseB = { id: '', lessonId: '', sectionId: '' };
  let otherOrgCourse = { id: '', lessonId: '', sectionId: '' };

  const createProfile = async (label: string) => {
    const email = `${label}-${suffix}@kb-cite-api.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${suffix}`, email });
    profileIds.push(userRow.id);

    return userRow.id;
  };

  const addOrgMember = (organizationId: string, profileId: string, roleId: number) =>
    createOrganizationMember({ organizationId, profileId, roleId, verified: true, status: 'ACTIVE' });

  const createCourse = async (label: string, organizationId: string, tutorId: string | null) => {
    const [group] = await db
      .insert(schema.group)
      .values({ name: `${label}-${suffix}`, organizationId })
      .returning();
    groupIds.push(group.id);
    if (tutorId) {
      await db.insert(schema.groupmember).values({ groupId: group.id, profileId: tutorId, roleId: ROLE.TUTOR });
    }

    const [course] = await db
      .insert(schema.course)
      .values({ title: `${label} course`, description: 'fixture', groupId: group.id, slug: `${label}-${suffix}` })
      .returning();
    courseIds.push(course.id);
    const [section] = await db
      .insert(schema.courseSection)
      .values({ title: `${label} section`, courseId: course.id, order: 1 })
      .returning();
    const [lesson] = await db
      .insert(schema.lesson)
      .values({
        title: `${label} lesson`,
        courseId: course.id,
        sectionId: section.id,
        order: 1,
        slug: `${label}-l-${suffix}`
      })
      .returning();

    return { id: course.id, lessonId: lesson.id, sectionId: section.id };
  };

  const citeDirectly = async (lessonId: string) => {
    const fingerprints = await getKbPageFingerprints([kbPageId], 'en');
    await upsertKbPageCitation({
      organizationId: orgId,
      kbPageId,
      lessonId,
      citedBy: adminId,
      fingerprint: fingerprints.get(kbPageId)!
    });
  };

  const changePage = (content: string) =>
    db.update(schema.blockLocale).set({ content }).where(eq(schema.blockLocale.blockId, blockId));

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();

    const organization = await createOrganization({ name: `kb-cite-api-${suffix}`, siteName: `kb-cite-api-${suffix}` });
    const otherOrganization = await createOrganization({
      name: `kb-cite-api-x-${suffix}`,
      siteName: `kb-cite-api-x-${suffix}`
    });
    orgId = organization.id;
    otherOrgId = otherOrganization.id;
    organizationIds.push(orgId, otherOrgId);

    adminId = await createProfile('admin');
    tutorAId = await createProfile('tutor-a');
    tutorBId = await createProfile('tutor-b');
    studentId = await createProfile('student');
    outsiderId = await createProfile('outsider');
    await addOrgMember(orgId, adminId, ROLE.ADMIN);
    await addOrgMember(orgId, tutorAId, ROLE.TUTOR);
    await addOrgMember(orgId, tutorBId, ROLE.TUTOR);
    await addOrgMember(orgId, studentId, ROLE.STUDENT);
    await addOrgMember(otherOrgId, outsiderId, ROLE.ADMIN);

    courseA = await createCourse('a', orgId, tutorAId);
    courseB = await createCourse('b', orgId, tutorBId);
    otherOrgCourse = await createCourse('x', otherOrgId, null);

    const [space] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgId, name: 'Team', slug: 'team', visibility: 'team' })
      .returning();
    const [kbPage] = await db
      .insert(schema.kbPage)
      .values({
        organizationId: orgId,
        ownerId: adminId,
        title: 'Lockout steps',
        origin: 'organization',
        visibility: 'team',
        spaceId: space.id
      })
      .returning();
    kbPageId = kbPage.id;

    const [block] = await db.insert(schema.block).values({ organizationId: orgId, type: 'note', data: {} }).returning();
    blockId = block.id;
    await db.insert(schema.blockLocale).values({ blockId, locale: 'en', content: '<p>Isolate the energy source.</p>' });
    await db.insert(schema.blockPlacement).values({ kbPageId, blockId, position: 'a0' });

    await citeDirectly(courseA.lessonId);
    await citeDirectly(courseB.lessonId);
  });

  afterAll(async () => {
    await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
    await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
    await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
    await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, organizationIds));
    await db.delete(schema.block).where(inArray(schema.block.organizationId, organizationIds));
    await db
      .delete(schema.organizationmember)
      .where(inArray(schema.organizationmember.organizationId, organizationIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('names citing lessons only in courses the key creator teaches, and every course for an admin', async () => {
    const forTutor = await listPublicApiKbPageLessonsService(orgId, tutorAId, { pageId: kbPageId });
    const forAdmin = await listPublicApiKbPageLessonsService(orgId, adminId, { pageId: kbPageId });

    expect(forTutor.lessons.map((lesson) => lesson.lessonId)).toEqual([courseA.lessonId]);
    expect(forTutor).toMatchObject({ lessonCount: 2, hiddenLessonCount: 1, outdatedLessonCount: 0 });
    expect(forAdmin.lessons.map((lesson) => lesson.lessonId).sort()).toEqual(
      [courseA.lessonId, courseB.lessonId].sort()
    );
  });

  it('keeps students and other organizations away from a page lessons', async () => {
    await expectStatus(listPublicApiKbPageLessonsService(orgId, studentId, { pageId: kbPageId }), 403);
    await expectStatus(listPublicApiKbPageLessonsService(orgId, outsiderId, { pageId: kbPageId }), 403);
    await expectStatus(listPublicApiKbPageLessonsService(otherOrgId, outsiderId, { pageId: kbPageId }), 404);
  });

  it('marks only the taught courses lessons as still right after the page changes', async () => {
    await changePage('<p>Isolate and lock every energy source.</p>');

    const before = await listPublicApiKbPageLessonsService(orgId, adminId, { pageId: kbPageId });
    expect(before.outdatedLessonCount).toBe(2);

    const confirmed = await confirmPublicApiKbPageLessonsService(orgId, tutorAId, { pageId: kbPageId });
    expect(confirmed.lessons).toEqual([expect.objectContaining({ lessonId: courseA.lessonId, isOutdated: false })]);
    expect(confirmed.outdatedLessonCount).toBe(1);

    const forAdmin = await listPublicApiKbPageLessonsService(orgId, adminId, { pageId: kbPageId });
    expect(forAdmin.lessons.find((lesson) => lesson.lessonId === courseB.lessonId)?.isOutdated).toBe(true);
  });

  it('creates a lesson from a page only in a course the key creator teaches in this organization', async () => {
    const payload = { courseId: courseA.id, sectionId: courseA.sectionId, title: 'Lockout lesson' };

    await expectStatus(createPublicApiLessonFromKbPageService(orgId, tutorBId, { pageId: kbPageId }, payload), 404);
    await expectStatus(
      createPublicApiLessonFromKbPageService(
        orgId,
        adminId,
        { pageId: kbPageId },
        { ...payload, courseId: otherOrgCourse.id, sectionId: null }
      ),
      404
    );
    await expectStatus(createPublicApiLessonFromKbPageService(orgId, studentId, { pageId: kbPageId }, payload), 403);

    const created = await createPublicApiLessonFromKbPageService(orgId, tutorAId, { pageId: kbPageId }, payload, {
      source: 'mcp',
      clientName: 'Claude'
    });
    const [createdLesson] = await db.select().from(schema.lesson).where(eq(schema.lesson.id, created.lessonId));
    expect(createdLesson.createdVia).toBe('mcp');
    const citations = await listPublicApiLessonKbCitationsService(orgId, tutorAId, {
      courseId: courseA.id,
      lessonId: created.lessonId
    });

    expect(created.courseId).toBe(courseA.id);
    expect(citations.citations).toEqual([expect.objectContaining({ kbPageId, isOutdated: false })]);
  });

  it('cites, reviews and uncites a page from a lesson for its course team only', async () => {
    const lesson = { courseId: courseA.id, lessonId: courseA.lessonId };

    await expectStatus(listPublicApiLessonKbCitationsService(orgId, tutorBId, lesson), 403);
    await expectStatus(listPublicApiLessonKbCitationsService(otherOrgId, outsiderId, lesson), 404);
    await expectStatus(
      listPublicApiLessonKbCitationsService(orgId, tutorAId, { courseId: courseA.id, lessonId: courseB.lessonId }),
      404
    );

    const listed = await listPublicApiLessonKbCitationsService(orgId, tutorAId, lesson);
    const citationId = listed.citations[0].id;
    await removePublicApiLessonKbCitationService(orgId, tutorAId, { ...lesson, citationId });
    expect((await listPublicApiLessonKbCitationsService(orgId, tutorAId, lesson)).citations).toEqual([]);

    const cited = await citePublicApiKbPageInLessonService(orgId, tutorAId, lesson, { pageId: kbPageId });
    expect(cited.citations).toEqual([expect.objectContaining({ kbPageId, isOutdated: false })]);

    await changePage('<p>Isolate, lock and tag every energy source.</p>');
    const outdated = await listPublicApiLessonKbCitationsService(orgId, tutorAId, lesson);
    expect(outdated.citations[0].isOutdated).toBe(true);

    await expectStatus(
      markPublicApiLessonKbCitationReviewedService(orgId, tutorAId, {
        courseId: courseB.id,
        lessonId: courseB.lessonId,
        citationId: outdated.citations[0].id
      }),
      403
    );
    const reviewed = await markPublicApiLessonKbCitationReviewedService(orgId, tutorAId, {
      ...lesson,
      citationId: outdated.citations[0].id
    });
    expect(reviewed.citations[0].isOutdated).toBe(false);
  });
});
