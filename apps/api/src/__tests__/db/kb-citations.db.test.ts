import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { createOrganization, createOrganizationMember, updateOrganization } from '@cio/db/queries/organization';
import { getKbPageFingerprints, upsertKbPageCitation } from '@cio/db/queries/kb';
import { ROLE } from '@cio/utils/constants';
import { courseRouter } from '@api/routes/course/course';
import { kbRouter } from '@api/routes/kb';
import { getPublicKbPageService } from '@api/services/kb/public-kb-page';
import { updateLessonWatchProgressService, upsertLessonCompletionService } from '@cio/core/services/lesson/lesson';
import { getLessonCompletion } from '@cio/db/queries/lesson';
import { Hono } from '@api/utils/hono';

const enqueuedEmails = vi.hoisted(() => [] as Array<{ template: string; to: unknown }>);

vi.mock('@api/services/jobs/email-jobs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@api/services/jobs/email-jobs')>();

  return {
    ...actual,
    enqueueTransactionalEmail: vi.fn(async (template: string, input: { to: unknown }) => {
      enqueuedEmails.push({ template, to: input.to });

      return { jobIds: [] };
    })
  };
});

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

function appAs(profileId: string, orgRoles: Record<string, number>) {
  const setSession = async (c: Context, next: Next) => {
    c.set('user', { id: profileId });
    c.set('session', { id: 'session' });
    c.set('orgRoles', orgRoles);
    await next();
  };

  return new Hono().use(setSession).route('/course', courseRouter).route('/kb', kbRouter);
}

function send(app: ReturnType<typeof appAs>, method: string, path: string, orgId: string, body?: unknown) {
  return app.request(path, {
    method,
    headers: { 'content-type': 'application/json', 'cio-org-id': orgId },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

describe.skipIf(!shouldRun)('kb page citations (database)', () => {
  const suffix = `${Date.now()}`;
  const siteName = `kb-cite-${suffix}`;
  const profileIds: string[] = [];
  const organizationIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds: string[] = [];

  let organizationId = '';
  let otherOrganizationId = '';
  let groupId = '';
  let kbPageId = '';
  let spaceId = '';
  let blockId = '';
  let academyCourse = { id: '', lessonId: '', sectionId: '' };
  let privateCourse = { id: '', lessonId: '' };
  let draftCourse = { id: '', lessonId: '' };
  let adminId = '';
  let courseTutorId = '';
  let otherTutorId = '';
  let studentId = '';
  let outsiderAdminId = '';

  const createProfile = async (label: string) => {
    const email = `${label}-${suffix}@kb-cite.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${suffix}`, email });
    profileIds.push(userRow.id);

    return userRow.id;
  };

  const addOrgMember = (orgId: string, profileId: string, roleId: number) =>
    createOrganizationMember({ organizationId: orgId, profileId, roleId, verified: true, status: 'ACTIVE' });

  const createCourse = async (label: string, values: Partial<typeof schema.course.$inferInsert>) => {
    const [course] = await db
      .insert(schema.course)
      .values({
        title: `${label} course`,
        description: 'Citation fixture',
        groupId,
        isPublished: true,
        slug: `${label}-${suffix}`,
        ...values
      })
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
      organizationId,
      kbPageId,
      lessonId,
      citedBy: adminId,
      fingerprint: fingerprints.get(kbPageId)!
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

    const organization = await createOrganization({ name: `kb-cite-${suffix}`, siteName });
    const otherOrganization = await createOrganization({ name: `kb-cite-other-${suffix}`, siteName: `${siteName}-x` });
    organizationId = organization.id;
    otherOrganizationId = otherOrganization.id;
    organizationIds.push(organizationId, otherOrganizationId);

    const [group] = await db
      .insert(schema.group)
      .values({ name: `kb-cite-${suffix}`, organizationId })
      .returning();
    groupId = group.id;
    groupIds.push(groupId);

    adminId = await createProfile('admin');
    courseTutorId = await createProfile('course-tutor');
    otherTutorId = await createProfile('other-tutor');
    studentId = await createProfile('student');
    outsiderAdminId = await createProfile('outsider');

    await addOrgMember(organizationId, adminId, ROLE.ADMIN);
    await addOrgMember(organizationId, courseTutorId, ROLE.TUTOR);
    await addOrgMember(organizationId, otherTutorId, ROLE.TUTOR);
    await addOrgMember(organizationId, studentId, ROLE.STUDENT);
    await addOrgMember(otherOrganizationId, outsiderAdminId, ROLE.ADMIN);

    academyCourse = await createCourse('academy', {});
    privateCourse = await createCourse('private', { isPrivate: true });
    draftCourse = await createCourse('draft', { isPublished: false });

    await db.insert(schema.groupmember).values([
      { groupId, profileId: courseTutorId, roleId: ROLE.TUTOR },
      { groupId, profileId: studentId, roleId: ROLE.STUDENT }
    ]);

    const [space] = await db
      .insert(schema.kbSpace)
      .values({ organizationId, name: 'Help center', slug: 'help-center', visibility: 'anyone' })
      .returning();
    spaceId = space.id;
    const [kbPage] = await db
      .insert(schema.kbPage)
      .values({
        organizationId,
        ownerId: adminId,
        title: 'Lockout steps',
        origin: 'organization',
        visibility: 'team',
        spaceId: space.id,
        status: 'published',
        slug: `lockout-${suffix}`
      })
      .returning();
    kbPageId = kbPage.id;

    const [block] = await db.insert(schema.block).values({ organizationId, type: 'note', data: {} }).returning();
    blockId = block.id;
    await db.insert(schema.blockLocale).values({ blockId, locale: 'en', content: '<p>Isolate the energy source.</p>' });
    await db.insert(schema.blockPlacement).values({ kbPageId, blockId, position: 'a0' });

    await citeDirectly(privateCourse.lessonId);
    await citeDirectly(draftCourse.lessonId);
  });

  afterAll(async () => {
    if (courseIds.length > 0) {
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    if (groupIds.length > 0) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (organizationIds.length > 0) {
      await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, organizationIds));
      await db.delete(schema.block).where(inArray(schema.block.organizationId, organizationIds));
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

  it('lets a course tutor cite a page and rejects a student of the course', async () => {
    const path = `/course/${academyCourse.id}/lesson/${academyCourse.lessonId}/kb-citations`;

    const studentResponse = await send(
      appAs(studentId, { [organizationId]: ROLE.STUDENT }),
      'POST',
      path,
      organizationId,
      {
        kbPageId
      }
    );
    expect(studentResponse.status).toBe(403);

    const tutorResponse = await send(
      appAs(courseTutorId, { [organizationId]: ROLE.TUTOR }),
      'POST',
      path,
      organizationId,
      {
        kbPageId
      }
    );
    expect(tutorResponse.status).toBe(201);
    const body = await tutorResponse.json();
    expect(body.data.citations).toEqual([
      expect.objectContaining({ kbPageId, kbPageTitle: 'Lockout steps', isOutdated: false })
    ]);
  });

  it('refuses a page from another organization', async () => {
    const [foreignPage] = await db
      .insert(schema.kbPage)
      .values({ organizationId: otherOrganizationId, ownerId: outsiderAdminId, title: 'Foreign', visibility: 'team' })
      .returning();
    const path = `/course/${academyCourse.id}/lesson/${academyCourse.lessonId}/kb-citations`;
    const response = await send(appAs(courseTutorId, { [organizationId]: ROLE.TUTOR }), 'POST', path, organizationId, {
      kbPageId: foreignPage.id
    });

    expect(response.status).toBe(404);
  });

  it('never shows citing lessons to readers, other organizations, or tutors outside the course', async () => {
    const path = `/kb/${kbPageId}/lessons`;

    const student = await send(appAs(studentId, { [organizationId]: ROLE.STUDENT }), 'GET', path, organizationId);
    expect(student.status).toBe(403);
    expect(JSON.stringify(await student.json())).not.toContain('academy course');

    const outsiderOwnOrg = await send(
      appAs(outsiderAdminId, { [otherOrganizationId]: ROLE.ADMIN }),
      'GET',
      path,
      otherOrganizationId
    );
    expect(outsiderOwnOrg.status).toBe(404);

    const outsiderSpoofed = await send(
      appAs(outsiderAdminId, { [otherOrganizationId]: ROLE.ADMIN }),
      'GET',
      path,
      organizationId
    );
    expect(outsiderSpoofed.status).toBe(403);

    const otherTutor = await send(appAs(otherTutorId, { [organizationId]: ROLE.TUTOR }), 'GET', path, organizationId);
    expect(otherTutor.status).toBe(200);
    const otherTutorBody = await otherTutor.json();
    expect(otherTutorBody.data.lessons).toEqual([]);
    expect(otherTutorBody.data.hiddenLessonCount).toBe(3);
    expect(JSON.stringify(otherTutorBody)).not.toContain('course');

    const admin = await send(appAs(adminId, { [organizationId]: ROLE.ADMIN }), 'GET', path, organizationId);
    const adminBody = await admin.json();
    expect(adminBody.data.lessons.map((lesson: { courseTitle: string }) => lesson.courseTitle).sort()).toEqual([
      'academy course',
      'draft course',
      'private course'
    ]);
    expect(adminBody.data.outdatedLessonCount).toBe(0);
  });

  it('shows only academy courses on the public learn card, behind the related courses toggle', async () => {
    const visitor = await getPublicKbPageService(siteName, `lockout-${suffix}`, {});
    expect(visitor?.relatedCourses).toEqual([
      { id: academyCourse.id, title: 'academy course', slug: `academy-${suffix}`, lessonCount: 1 }
    ]);

    await updateOrganization(organizationId, {
      settings: { kb: { site: { features: { relatedCourses: false } } } }
    } as never);
    const hidden = await getPublicKbPageService(siteName, `lockout-${suffix}`, {});
    expect(hidden?.relatedCourses).toEqual([]);

    await updateOrganization(organizationId, {
      settings: { kb: { site: { features: { relatedCourses: true } } } }
    } as never);
  });

  it('does not flag lessons when the editor only gives a heading a new anchor id', async () => {
    const admin = appAs(adminId, { [organizationId]: ROLE.ADMIN });
    await db
      .update(schema.blockLocale)
      .set({ content: '<h2 id="first-anchor">Steps</h2><p>Isolate the energy source.</p>' })
      .where(eq(schema.blockLocale.blockId, blockId));
    await send(admin, 'POST', `/kb/${kbPageId}/lessons/confirm`, organizationId);

    await db
      .update(schema.blockLocale)
      .set({ content: '<h2 id="second-anchor">Steps</h2><p>Isolate the energy source.</p>' })
      .where(eq(schema.blockLocale.blockId, blockId));

    const lessons = await (await send(admin, 'GET', `/kb/${kbPageId}/lessons`, organizationId)).json();
    expect(lessons.data.outdatedLessonCount).toBe(0);
  });

  it('flags citing lessons when the page changes, and "still right" clears it and tells the course team', async () => {
    await db
      .update(schema.blockLocale)
      .set({ content: '<p>Isolate and lock out every energy source.</p>' })
      .where(eq(schema.blockLocale.blockId, blockId));

    const admin = appAs(adminId, { [organizationId]: ROLE.ADMIN });
    const lessons = await (await send(admin, 'GET', `/kb/${kbPageId}/lessons`, organizationId)).json();
    expect(lessons.data.outdatedLessonCount).toBe(3);
    expect(lessons.data.changedBlockIds).toEqual([blockId]);

    const review = await (await send(admin, 'GET', '/kb/review', organizationId)).json();
    const reviewed = review.data.find((kbPage: { id: string }) => kbPage.id === kbPageId);
    expect(reviewed.reasons).toContainEqual({ kind: 'lessons_outdated', lessonCount: 3, source: null });

    const lessonPath = `/course/${academyCourse.id}/lesson/${academyCourse.lessonId}/kb-citations`;
    const tutor = appAs(courseTutorId, { [organizationId]: ROLE.TUTOR });
    const lessonCitations = await (await send(tutor, 'GET', lessonPath, organizationId)).json();
    expect(lessonCitations.data.citations[0]).toMatchObject({ isOutdated: true, changedBlockCount: 1 });

    const confirmed = await send(admin, 'POST', `/kb/${kbPageId}/lessons/confirm`, organizationId);
    expect(confirmed.status).toBe(200);
    expect((await confirmed.json()).data.outdatedLessonCount).toBe(0);
    expect(enqueuedEmails).toContainEqual({
      template: 'kbPageLessonsConfirmed',
      to: `course-tutor-${suffix}@kb-cite.test`
    });
  });

  it('never lets a tutor mark lessons in courses they do not teach as still right', async () => {
    await db
      .update(schema.blockLocale)
      .set({ content: '<p>Isolate, lock out and tag every energy source.</p>' })
      .where(eq(schema.blockLocale.blockId, blockId));
    enqueuedEmails.length = 0;

    const otherTutor = appAs(otherTutorId, { [organizationId]: ROLE.TUTOR });
    const confirmed = await send(otherTutor, 'POST', `/kb/${kbPageId}/lessons/confirm`, organizationId);
    expect(confirmed.status).toBe(200);

    const admin = appAs(adminId, { [organizationId]: ROLE.ADMIN });
    const lessons = await (await send(admin, 'GET', `/kb/${kbPageId}/lessons`, organizationId)).json();
    expect(lessons.data.outdatedLessonCount).toBe(3);
    expect(enqueuedEmails).toEqual([]);

    await db
      .update(schema.blockLocale)
      .set({ content: '<p>Isolate and lock out every energy source.</p>' })
      .where(eq(schema.blockLocale.blockId, blockId));
    await send(admin, 'POST', `/kb/${kbPageId}/lessons/confirm`, organizationId);
  });

  it('flags lessons from a synced page when its source content hash changes, unless the source opts out', async () => {
    const [syncedPage] = await db
      .insert(schema.kbPage)
      .values({
        organizationId,
        ownerId: adminId,
        title: 'Synced runbook',
        origin: 'organization',
        visibility: 'team',
        spaceId
      })
      .returning();
    const [source] = await db
      .insert(schema.kbSource)
      .values({
        organizationId,
        provider: 'notion',
        accountName: 'Ops wiki',
        externalAccountId: `ws-${suffix}`,
        accessTokenEncrypted: 'encrypted',
        createdBy: adminId
      })
      .returning();
    await db
      .insert(schema.kbPageSource)
      .values({ kbPageId: syncedPage.id, sourceId: source.id, externalId: `notion-${suffix}`, contentHash: 'v1' });

    const tutor = appAs(courseTutorId, { [organizationId]: ROLE.TUTOR });
    const citePath = `/course/${academyCourse.id}/lesson/${academyCourse.lessonId}/kb-citations`;
    expect((await send(tutor, 'POST', citePath, organizationId, { kbPageId: syncedPage.id })).status).toBe(201);

    await db
      .update(schema.kbPageSource)
      .set({ contentHash: 'v2' })
      .where(eq(schema.kbPageSource.kbPageId, syncedPage.id));

    const admin = appAs(adminId, { [organizationId]: ROLE.ADMIN });
    const lessons = await (await send(admin, 'GET', `/kb/${syncedPage.id}/lessons`, organizationId)).json();
    expect(lessons.data).toMatchObject({ outdatedLessonCount: 1, changedInSource: 'notion' });

    const review = await (await send(admin, 'GET', '/kb/review', organizationId)).json();
    const reviewed = review.data.find((kbPage: { id: string }) => kbPage.id === syncedPage.id);
    expect(reviewed.reasons).toContainEqual({ kind: 'lessons_outdated', lessonCount: 1, source: 'notion' });

    await db.update(schema.kbSource).set({ flagLessons: false }).where(eq(schema.kbSource.id, source.id));
    const optedOut = await (await send(admin, 'GET', `/kb/${syncedPage.id}/lessons`, organizationId)).json();
    expect(optedOut.data.outdatedLessonCount).toBe(0);
  });

  it('creates a lesson from a page only in a course the caller teaches, and cites the page', async () => {
    const body = { courseId: academyCourse.id, sectionId: academyCourse.sectionId, title: 'Lockout lesson' };

    const otherTutor = await send(
      appAs(otherTutorId, { [organizationId]: ROLE.TUTOR }),
      'POST',
      `/kb/${kbPageId}/lessons`,
      organizationId,
      body
    );
    expect(otherTutor.status).toBe(404);

    const outsider = await send(
      appAs(outsiderAdminId, { [otherOrganizationId]: ROLE.ADMIN }),
      'POST',
      `/kb/${kbPageId}/lessons`,
      otherOrganizationId,
      body
    );
    expect(outsider.status).toBe(404);

    const created = await send(
      appAs(courseTutorId, { [organizationId]: ROLE.TUTOR }),
      'POST',
      `/kb/${kbPageId}/lessons`,
      organizationId,
      body
    );
    expect(created.status).toBe(201);
    const { lessonId } = (await created.json()).data;

    const placements = await db
      .select({ content: schema.blockLocale.content })
      .from(schema.blockPlacement)
      .innerJoin(schema.blockLocale, eq(schema.blockLocale.blockId, schema.blockPlacement.blockId))
      .where(eq(schema.blockPlacement.lessonId, lessonId));
    expect(placements.map((placement) => placement.content)).toEqual([
      '<p>Isolate and lock out every energy source.</p>'
    ]);

    const citations = await db.select().from(schema.kbPageCitation).where(eq(schema.kbPageCitation.lessonId, lessonId));
    expect(citations).toHaveLength(1);
    expect(citations[0].kbPageId).toBe(kbPageId);
  });

  describe('required reading', () => {
    let reading = { id: '', lessonId: '' };
    let citationId = '';

    const citationsPath = () => `/course/${reading.id}/lesson/${reading.lessonId}/kb-citations`;
    const completionPath = () => `/course/${reading.id}/lesson/${reading.lessonId}/completion`;
    const tutor = () => appAs(courseTutorId, { [organizationId]: ROLE.TUTOR });
    const student = () => appAs(studentId, { [organizationId]: ROLE.STUDENT });

    beforeAll(async () => {
      reading = await createCourse('reading', {});
      const cited = await send(tutor(), 'POST', citationsPath(), organizationId, {
        kbPageId,
        note: 'Read before your first lockout'
      });
      citationId = (await cited.json()).data.citations[0].id;
    });

    it('lets only the course team make a page required, anchor it and add a note', async () => {
      const settings = { isRequired: true, anchorBlockId: 'steps', note: 'Read the steps first' };

      const fromStudent = await send(student(), 'PATCH', `${citationsPath()}/${citationId}`, organizationId, settings);
      expect(fromStudent.status).toBe(403);

      const fromOtherTutor = await send(
        appAs(otherTutorId, { [organizationId]: ROLE.TUTOR }),
        'PATCH',
        `${citationsPath()}/${citationId}`,
        organizationId,
        settings
      );
      expect(fromOtherTutor.status).toBe(403);

      const fromTutor = await send(tutor(), 'PATCH', `${citationsPath()}/${citationId}`, organizationId, settings);
      expect(fromTutor.status).toBe(200);
      expect((await fromTutor.json()).data.citations[0]).toMatchObject(settings);
    });

    it('shows an enrolled student the page with no reading progress, and hides it from other organizations', async () => {
      const listed = await send(student(), 'GET', citationsPath(), organizationId);
      expect(listed.status).toBe(200);
      expect((await listed.json()).data.citations).toEqual([
        expect.objectContaining({ id: citationId, isRequired: true, isVisibleToLearners: true, read: null })
      ]);

      const outsider = await send(
        appAs(outsiderAdminId, { [otherOrganizationId]: ROLE.ADMIN }),
        'GET',
        citationsPath(),
        organizationId
      );
      expect(outsider.status).toBe(403);
    });

    it('refuses to complete the lesson until the student reads the required page to the end', async () => {
      const blocked = await send(student(), 'PUT', completionPath(), organizationId, { isComplete: true });
      expect(blocked.status).toBe(409);
      expect(await blocked.json()).toMatchObject({ code: 'KB_REQUIRED_READING_INCOMPLETE' });

      const tooFast = await send(student(), 'PUT', `${citationsPath()}/${citationId}/read`, organizationId, {
        progress: 100,
        reachedEnd: true
      });
      expect(tooFast.status).toBe(200);
      expect((await tooFast.json()).data.citations[0].read).toMatchObject({ progress: 100, completedAt: null });
      expect((await send(student(), 'PUT', completionPath(), organizationId, { isComplete: true })).status).toBe(409);

      await db
        .update(schema.kbPageRead)
        .set({ openedAt: new Date(Date.now() - 60_000).toISOString() })
        .where(eq(schema.kbPageRead.profileId, studentId));
      const read = await send(student(), 'PUT', `${citationsPath()}/${citationId}/read`, organizationId, {
        progress: 100,
        reachedEnd: true
      });
      expect((await read.json()).data.citations[0].read.completedAt).toEqual(expect.any(String));

      const completed = await send(student(), 'PUT', completionPath(), organizationId, { isComplete: true });
      expect(completed.status).toBe(200);
    });

    it('keeps a page read after it changes, so a finished lesson does not lock again', async () => {
      await db
        .update(schema.blockLocale)
        .set({ content: '<p>Isolate, lock out and verify every energy source.</p>' })
        .where(eq(schema.blockLocale.blockId, blockId));
      await send(student(), 'PUT', `${citationsPath()}/${citationId}/read`, organizationId, {
        progress: 20,
        reachedEnd: false
      });

      const listed = await (await send(student(), 'GET', citationsPath(), organizationId)).json();
      expect(listed.data.citations[0].read.completedAt).toEqual(expect.any(String));
      expect((await send(student(), 'PUT', completionPath(), organizationId, { isComplete: true })).status).toBe(200);
    });

    it('waits for required reading before a watched video completes the lesson', async () => {
      const assetId = `asset-${suffix}`;
      const [videoBlock] = await db
        .insert(schema.block)
        .values({ organizationId, type: 'video', data: { type: 'upload', assetId, link: 'https://video.test/a.mp4' } })
        .returning();
      const [videoPlacement] = await db
        .insert(schema.blockPlacement)
        .values({ lessonId: reading.lessonId, blockId: videoBlock.id, position: 'a0' })
        .returning();
      await db
        .update(schema.lesson)
        .set({ completionPolicy: 'video_watch' })
        .where(eq(schema.lesson.id, reading.lessonId));
      await db.delete(schema.kbPageRead).where(eq(schema.kbPageRead.profileId, studentId));
      await db.delete(schema.lessonCompletion).where(eq(schema.lessonCompletion.lessonId, reading.lessonId));

      const watched = await updateLessonWatchProgressService(reading.lessonId, studentId, {
        assetId,
        positionSeconds: 60,
        durationSeconds: 60,
        playedDeltaSeconds: 5
      } as never);
      expect(watched).toMatchObject({ isComplete: true, didJustComplete: false });
      expect((await getLessonCompletion(reading.lessonId, studentId))?.isComplete ?? false).toBe(false);

      await db.insert(schema.kbPageRead).values({
        organizationId,
        kbPageId,
        profileId: studentId,
        lessonId: reading.lessonId,
        openedAt: new Date(Date.now() - 60_000).toISOString()
      });
      const read = await send(student(), 'PUT', `${citationsPath()}/${citationId}/read`, organizationId, {
        progress: 100,
        reachedEnd: true
      });
      expect((await read.json()).data.isLessonComplete).toBe(true);
      expect((await getLessonCompletion(reading.lessonId, studentId))?.isComplete).toBe(true);

      await db.delete(schema.blockPlacement).where(eq(schema.blockPlacement.id, videoPlacement.id));
      await db.update(schema.lesson).set({ completionPolicy: 'manual' }).where(eq(schema.lesson.id, reading.lessonId));
    });

    it('lets a tutor mark the lesson complete for a student without reading', async () => {
      await db.delete(schema.kbPageRead).where(eq(schema.kbPageRead.profileId, studentId));

      const asAdmin = await upsertLessonCompletionService(reading.lessonId, studentId, true, 'admin');
      expect(asAdmin.isComplete).toBe(true);
    });
  });
});
