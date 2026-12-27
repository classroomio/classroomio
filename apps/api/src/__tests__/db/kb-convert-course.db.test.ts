import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { createOrganization, createOrganizationMember } from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import { kbRouter } from '@api/routes/kb';
import { Hono } from '@api/utils/hono';

const blockFailure = vi.hoisted(() => ({ failOnCall: 0, calls: 0 }));

vi.mock('@cio/core/services/block/block', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/core/services/block/block')>();

  return {
    ...actual,
    createLessonBlock: vi.fn(async (...args: Parameters<typeof actual.createLessonBlock>) => {
      blockFailure.calls += 1;
      if (blockFailure.failOnCall > 0 && blockFailure.calls === blockFailure.failOnCall) {
        throw new Error('Simulated block copy failure');
      }

      return actual.createLessonBlock(...args);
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

  return new Hono().use(setSession).route('/kb', kbRouter);
}

function send(app: ReturnType<typeof appAs>, method: string, path: string, orgId: string, body?: unknown) {
  return app.request(path, {
    method,
    headers: { 'content-type': 'application/json', 'cio-org-id': orgId },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

describe.skipIf(!shouldRun)('kb page convert to course (database)', () => {
  const suffix = `${Date.now()}`;
  const profileIds: string[] = [];
  const organizationIds: string[] = [];

  let organizationId = '';
  let otherOrganizationId = '';
  let adminId = '';
  let tutorId = '';
  let outsiderAdminId = '';
  const pages: Record<string, string> = {};

  const createProfile = async (label: string) => {
    const email = `${label}-${suffix}@kb-convert.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${suffix}`, email });
    profileIds.push(userRow.id);

    return userRow.id;
  };

  const createPage = async (
    key: string,
    values: { parentKey?: string; sortOrder?: number; html?: string; visibility?: 'team' | 'private'; ownerId?: string }
  ) => {
    const [kbPage] = await db
      .insert(schema.kbPage)
      .values({
        organizationId,
        ownerId: values.ownerId ?? adminId,
        title: key,
        origin: 'organization',
        visibility: values.visibility ?? 'team',
        parentId: values.parentKey ? pages[values.parentKey] : null,
        sortOrder: values.sortOrder ?? 0,
        plainText: values.html ? values.html.replace(/<[^>]*>/g, '') : ''
      })
      .returning();
    pages[key] = kbPage.id;

    if (values.html) {
      const [block] = await db.insert(schema.block).values({ organizationId, type: 'note', data: {} }).returning();
      await db.insert(schema.blockLocale).values({ blockId: block.id, locale: 'en', content: values.html });
      await db.insert(schema.blockPlacement).values({ kbPageId: kbPage.id, blockId: block.id, position: 'a0' });
    }

    return kbPage.id;
  };

  const convertedCourseId = async (kbPageId: string) => {
    const [row] = await db
      .select({ convertedCourseId: schema.kbPage.convertedCourseId })
      .from(schema.kbPage)
      .where(eq(schema.kbPage.id, kbPageId));

    return row?.convertedCourseId ?? null;
  };

  const orgCourses = async () => {
    const groups = await db
      .select({ id: schema.group.id })
      .from(schema.group)
      .where(eq(schema.group.organizationId, organizationId));
    if (groups.length === 0) return [];

    return db
      .select({ id: schema.course.id, status: schema.course.status })
      .from(schema.course)
      .where(
        inArray(
          schema.course.groupId,
          groups.map((group) => group.id)
        )
      );
  };

  const treePayload = () => ({
    courseTitle: 'Getting started course',
    sections: [
      {
        title: 'Getting started',
        lessons: [
          { title: 'Overview', parts: [{ kbPageId: pages.root }] },
          { title: 'Welcome', parts: [{ kbPageId: pages.welcome }] }
        ]
      },
      {
        title: 'Guides',
        lessons: [
          { title: 'Install', parts: [{ kbPageId: pages.install }] },
          { title: 'Install on Mac', parts: [{ kbPageId: pages.mac }] }
        ]
      }
    ],
    unsectionedLessons: []
  });

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();

    const organization = await createOrganization({ name: `kb-convert-${suffix}`, siteName: `kb-convert-${suffix}` });
    const otherOrganization = await createOrganization({
      name: `kb-convert-other-${suffix}`,
      siteName: `kb-convert-other-${suffix}`
    });
    organizationId = organization.id;
    otherOrganizationId = otherOrganization.id;
    organizationIds.push(organizationId, otherOrganizationId);

    adminId = await createProfile('admin');
    tutorId = await createProfile('tutor');
    outsiderAdminId = await createProfile('outsider');

    await createOrganizationMember({
      organizationId,
      profileId: adminId,
      roleId: ROLE.ADMIN,
      verified: true,
      status: 'ACTIVE'
    });
    await createOrganizationMember({
      organizationId,
      profileId: tutorId,
      roleId: ROLE.TUTOR,
      verified: true,
      status: 'ACTIVE'
    });
    await createOrganizationMember({
      organizationId: otherOrganizationId,
      profileId: outsiderAdminId,
      roleId: ROLE.ADMIN,
      verified: true,
      status: 'ACTIVE'
    });

    await createPage('root', { html: '<p>Start here.</p>' });
    await createPage('welcome', { parentKey: 'root', sortOrder: 0, html: '<p>Welcome aboard.</p>' });
    await createPage('guides', { parentKey: 'root', sortOrder: 1 });
    await createPage('install', { parentKey: 'guides', html: '<p>Install the app.</p>' });
    await createPage('mac', { parentKey: 'install', html: '<p>On a Mac.</p>' });
    await createPage('secret', {
      parentKey: 'root',
      sortOrder: 2,
      html: '<p>Private.</p>',
      visibility: 'private',
      ownerId: tutorId
    });
    await createPage('unrelated', { html: '<p>Elsewhere.</p>' });
  });

  beforeEach(() => {
    blockFailure.failOnCall = 0;
    blockFailure.calls = 0;
  });

  afterAll(async () => {
    if (organizationIds.length === 0) return;

    const groups = await db
      .select({ id: schema.group.id })
      .from(schema.group)
      .where(inArray(schema.group.organizationId, organizationIds));
    const groupIds = groups.map((group) => group.id);

    if (groupIds.length > 0) {
      const courses = await db
        .select({ id: schema.course.id })
        .from(schema.course)
        .where(inArray(schema.course.groupId, groupIds));
      const courseIds = courses.map((course) => course.id);

      if (courseIds.length > 0) {
        await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
        await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
        await db.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, courseIds));
        await db.delete(schema.courseActivity).where(inArray(schema.courseActivity.courseId, courseIds));
        await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
      }

      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }

    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, organizationIds));
    await db.delete(schema.block).where(inArray(schema.block.organizationId, organizationIds));
    await db
      .delete(schema.organizationmember)
      .where(inArray(schema.organizationmember.organizationId, organizationIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('lists the page tree the admin may read, with what each page would copy', async () => {
    const response = await send(
      appAs(adminId, { [organizationId]: ROLE.ADMIN }),
      'GET',
      `/kb/${pages.root}/convert-to-course`,
      organizationId
    );
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.root).toEqual(expect.objectContaining({ id: pages.root, hasContent: true, blockTypes: ['note'] }));
    expect(body.data.pages.map((page: { title: string }) => page.title).sort()).toEqual([
      'guides',
      'install',
      'mac',
      'welcome'
    ]);
    expect(body.data.pages.find((page: { title: string }) => page.title === 'guides').hasContent).toBe(false);
  });

  it('rejects tutors and admins of other organizations', async () => {
    const tutorPreview = await send(
      appAs(tutorId, { [organizationId]: ROLE.TUTOR }),
      'GET',
      `/kb/${pages.root}/convert-to-course`,
      organizationId
    );
    expect(tutorPreview.status).toBe(403);

    const tutorConvert = await send(
      appAs(tutorId, { [organizationId]: ROLE.TUTOR }),
      'POST',
      `/kb/${pages.root}/convert-to-course`,
      organizationId,
      treePayload()
    );
    expect(tutorConvert.status).toBe(403);

    const outsiderConvert = await send(
      appAs(outsiderAdminId, { [otherOrganizationId]: ROLE.ADMIN }),
      'POST',
      `/kb/${pages.root}/convert-to-course`,
      otherOrganizationId,
      treePayload()
    );
    expect(outsiderConvert.status).toBe(404);
    expect(await orgCourses()).toEqual([]);
  });

  it('refuses pages outside the tree or hidden from the admin, before creating anything', async () => {
    for (const foreignKey of ['unrelated', 'secret']) {
      const payload = treePayload();
      payload.sections[1].lessons.push({ title: foreignKey, parts: [{ kbPageId: pages[foreignKey] }] });

      const response = await send(
        appAs(adminId, { [organizationId]: ROLE.ADMIN }),
        'POST',
        `/kb/${pages.root}/convert-to-course`,
        organizationId,
        payload
      );
      expect(response.status).toBe(404);
    }

    expect(await orgCourses()).toEqual([]);
  });

  it('removes everything it created when a step fails', async () => {
    blockFailure.failOnCall = 3;

    const response = await send(
      appAs(adminId, { [organizationId]: ROLE.ADMIN }),
      'POST',
      `/kb/${pages.root}/convert-to-course`,
      organizationId,
      treePayload()
    );
    expect(response.status).toBe(500);

    const courses = await orgCourses();
    expect(courses.every((course) => course.status === 'DELETED')).toBe(true);
    const courseIds = courses.map((course) => course.id);
    if (courseIds.length > 0) {
      const lessons = await db.select().from(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      const sections = await db
        .select()
        .from(schema.courseSection)
        .where(inArray(schema.courseSection.courseId, courseIds));
      expect(lessons).toEqual([]);
      expect(sections).toEqual([]);
    }
    expect(await convertedCourseId(pages.root)).toBeNull();
  });

  it('creates sections and lessons from the tree, copying blocks and citing each page', async () => {
    const response = await send(
      appAs(adminId, { [organizationId]: ROLE.ADMIN }),
      'POST',
      `/kb/${pages.root}/convert-to-course`,
      organizationId,
      treePayload()
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    const courseId = body.data.courseId as string;

    const [course] = await db.select().from(schema.course).where(eq(schema.course.id, courseId));
    expect(course.title).toBe('Getting started course');
    expect(course.description).toBe('Start here.');

    const sections = await db.select().from(schema.courseSection).where(eq(schema.courseSection.courseId, courseId));
    expect(sections.map((section) => section.title).sort()).toEqual(['Getting started', 'Guides']);

    const lessons = await db.select().from(schema.lesson).where(eq(schema.lesson.courseId, courseId));
    expect(lessons).toHaveLength(4);

    const citations = await db
      .select({ kbPageId: schema.kbPageCitation.kbPageId, lessonId: schema.kbPageCitation.lessonId })
      .from(schema.kbPageCitation)
      .where(
        inArray(
          schema.kbPageCitation.lessonId,
          lessons.map((lesson) => lesson.id)
        )
      );
    const citedByTitle = Object.fromEntries(
      lessons.map((lesson) => [
        lesson.title,
        citations.filter((citation) => citation.lessonId === lesson.id).map((c) => c.kbPageId)
      ])
    );
    expect(citedByTitle).toEqual({
      Overview: [pages.root],
      Welcome: [pages.welcome],
      Install: [pages.install],
      'Install on Mac': [pages.mac]
    });

    const macLesson = lessons.find((lesson) => lesson.title === 'Install on Mac')!;
    const copied = await db
      .select({ content: schema.blockLocale.content })
      .from(schema.blockPlacement)
      .innerJoin(schema.blockLocale, eq(schema.blockLocale.blockId, schema.blockPlacement.blockId))
      .where(eq(schema.blockPlacement.lessonId, macLesson.id));
    expect(copied.map((row) => row.content)).toEqual(['<p>On a Mac.</p>']);

    expect(await convertedCourseId(pages.root)).toBe(courseId);

    const again = await send(
      appAs(adminId, { [organizationId]: ROLE.ADMIN }),
      'POST',
      `/kb/${pages.root}/convert-to-course`,
      organizationId,
      treePayload()
    );
    expect(again.status).toBe(409);
  });
});
