import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants/roles';
import {
  createPublicApiKbPageService,
  deletePublicApiKbPageService,
  getPublicApiKbPageService,
  getPublicApiKbSpaceService,
  getPublicApiKbSiteSettingsService,
  listPublicApiKbPagesService,
  listPublicApiKbSpacesService,
  publishPublicApiKbPageService,
  restorePublicApiKbPageService,
  searchPublicApiKbPagesService,
  updatePublicApiKbPageService,
  updatePublicApiKbSiteSettingsService,
  updatePublicApiKbSpaceService
} from '@api/services/v1/kb';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const PAGE_QUERY = { page: 1, limit: 100 };

async function expectStatus(promise: Promise<unknown>, status: number) {
  await expect(promise).rejects.toMatchObject({ statusCode: status });
}

describe.skipIf(!shouldRun)('Knowledge Base public API (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgA = randomUUID();
  const orgB = randomUUID();
  const userIds: string[] = [];
  const ids: Record<string, string> = {};

  const createProfile = async (label: string) => {
    const email = `${label}-${runId}@kb-api.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${runId}`, email });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const addMember = (organizationId: string, profileId: string, roleId: number) =>
    db.insert(schema.organizationmember).values({ organizationId, profileId, roleId, status: 'ACTIVE' });

  const createSpace = async (organizationId: string, name: string, visibility: 'team' | 'members' | 'anyone') => {
    const [row] = await db.insert(schema.kbSpace).values({ organizationId, name, visibility }).returning();

    return row.id;
  };

  const createPage = async (values: Partial<typeof schema.kbPage.$inferInsert> & { title: string }) => {
    const [row] = await db
      .insert(schema.kbPage)
      .values({ organizationId: orgA, ownerId: ids.adminA, origin: 'organization', ...values })
      .returning();

    return row.id;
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
    await db.insert(schema.organization).values([
      { id: orgA, name: `KB A ${runId}`, siteName: `kb-a-${runId}` },
      { id: orgB, name: `KB B ${runId}`, siteName: `kb-b-${runId}` }
    ]);

    ids.adminA = await createProfile('admin-a');
    ids.tutorA = await createProfile('tutor-a');
    ids.studentA = await createProfile('student-a');
    ids.adminB = await createProfile('admin-b');
    ids.outsider = await createProfile('outsider');
    ids.writerA = await createProfile('writer-a');
    await addMember(orgA, ids.adminA, ROLE.ADMIN);
    await addMember(orgA, ids.tutorA, ROLE.TUTOR);
    await addMember(orgA, ids.studentA, ROLE.STUDENT);
    await addMember(orgA, ids.writerA, ROLE.TUTOR);
    await addMember(orgB, ids.adminB, ROLE.ADMIN);

    ids.teamSpace = await createSpace(orgA, 'Team', 'team');
    ids.memberSpace = await createSpace(orgA, 'Members', 'members');
    ids.bSpace = await createSpace(orgB, 'Other org', 'anyone');

    ids.teamDraft = await createPage({
      title: 'Onboarding checklist',
      plainText: 'onboarding checklist for new tutors',
      visibility: 'team',
      spaceId: ids.teamSpace
    });
    ids.memberPublished = await createPage({
      title: 'Refund policy',
      plainText: 'refund policy for students',
      visibility: 'team',
      spaceId: ids.memberSpace,
      status: 'published',
      slug: `refund-${runId}`
    });
    ids.memberDraft = await createPage({
      title: 'Exam rules draft',
      plainText: 'exam rules under review',
      visibility: 'team',
      spaceId: ids.memberSpace
    });
    ids.privateAdmin = await createPage({ title: 'Admin notes', plainText: 'secret admin notes' });
    ids.privateTutor = await createPage({ title: 'Tutor notes', plainText: 'secret tutor notes', ownerId: ids.tutorA });
    ids.lessonCapture = await createPage({
      title: 'Lesson capture',
      plainText: 'secret lesson capture',
      origin: 'lesson_capture'
    });
    const [bPage] = await db
      .insert(schema.kbPage)
      .values({
        organizationId: orgB,
        ownerId: ids.adminB,
        title: 'Onboarding elsewhere',
        plainText: 'onboarding secret of another organization',
        visibility: 'team',
        spaceId: ids.bSpace,
        status: 'published',
        slug: `elsewhere-${runId}`
      })
      .returning();
    ids.bPage = bPage.id;
  });

  afterAll(async () => {
    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, [orgA, orgB]));
    await db.delete(schema.kbSpace).where(inArray(schema.kbSpace.organizationId, [orgA, orgB]));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, [orgA, orgB]));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgA, orgB]));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  const listIds = async (orgId: string, actorId: string, query = {}) => {
    const result = await listPublicApiKbPagesService(orgId, actorId, { ...PAGE_QUERY, ...query });

    return result.items.map((page) => page.id);
  };

  describe('reading', () => {
    it('lists own pages and every space page for an admin, and never another person private page', async () => {
      const pageIds = await listIds(orgA, ids.adminA);

      expect(pageIds.sort()).toEqual([ids.teamDraft, ids.memberPublished, ids.memberDraft, ids.privateAdmin].sort());
    });

    it('lists only published member and public space pages for a student', async () => {
      expect(await listIds(orgA, ids.studentA)).toEqual([ids.memberPublished]);
    });

    it('keeps each organization to its own pages', async () => {
      expect(await listIds(orgB, ids.adminB)).toEqual([ids.bPage]);
      expect(await listIds(orgA, ids.adminA)).not.toContain(ids.bPage);
    });

    it('rejects a key creator who is not a member of the organization', async () => {
      await expectStatus(listIds(orgA, ids.outsider), 403);
      await expectStatus(listIds(orgA, ids.adminB), 403);
    });

    it('filters by space and status', async () => {
      expect((await listIds(orgA, ids.adminA, { spaceId: ids.memberSpace, status: 'draft' })).sort()).toEqual([
        ids.memberDraft
      ]);
    });

    it('lets only the team ask for pages that need review', async () => {
      await db
        .update(schema.kbPage)
        .set({ verifiedUntil: '2020-01-01T00:00:00Z' })
        .where(eq(schema.kbPage.id, ids.memberPublished));

      expect(await listIds(orgA, ids.tutorA, { needsReview: true })).toEqual([ids.memberPublished]);
      await expectStatus(listIds(orgA, ids.studentA, { needsReview: true }), 403);

      await db.update(schema.kbPage).set({ verifiedUntil: null }).where(eq(schema.kbPage.id, ids.memberPublished));
    });

    it('returns a readable page with its blocks and hides pages from other people and other organizations', async () => {
      const page = await getPublicApiKbPageService(orgA, ids.adminA, { pageId: ids.privateAdmin });

      expect(page).toMatchObject({ id: ids.privateAdmin, isPrivate: true, canWrite: true, blocks: [] });
      await expectStatus(getPublicApiKbPageService(orgA, ids.adminA, { pageId: ids.privateTutor }), 404);
      await expectStatus(getPublicApiKbPageService(orgA, ids.adminA, { pageId: ids.lessonCapture }), 404);
      await expectStatus(getPublicApiKbPageService(orgA, ids.adminA, { pageId: ids.bPage }), 404);
      await expectStatus(getPublicApiKbPageService(orgA, ids.studentA, { pageId: ids.memberDraft }), 404);
    });

    it('returns help center reader feedback counts with a page', async () => {
      await db.insert(schema.kbPageFeedback).values([
        { kbPageId: ids.memberPublished, visitorKey: randomUUID(), helpful: true },
        { kbPageId: ids.memberPublished, visitorKey: randomUUID(), helpful: true },
        { kbPageId: ids.memberPublished, visitorKey: randomUUID(), helpful: false }
      ]);

      const page = await getPublicApiKbPageService(orgA, ids.tutorA, { pageId: ids.memberPublished });

      expect(page.readerFeedback).toEqual({ helpful: 2, notHelpful: 1 });
      expect(page.publicPageViews).toBe(0);
    });

    it('searches only what the key creator can read', async () => {
      const adminSecret = await searchPublicApiKbPagesService(orgA, ids.adminA, { q: 'secret', limit: 10 });
      const tutorSecret = await searchPublicApiKbPagesService(orgA, ids.tutorA, { q: 'secret', limit: 10 });
      const adminOnboarding = await searchPublicApiKbPagesService(orgA, ids.adminA, { q: 'onboarding', limit: 10 });
      const studentOnboarding = await searchPublicApiKbPagesService(orgA, ids.studentA, { q: 'onboarding', limit: 10 });
      const studentRefund = await searchPublicApiKbPagesService(orgA, ids.studentA, { q: 'refund', limit: 10 });

      expect(adminSecret.map((hit) => hit.id)).toEqual([ids.privateAdmin]);
      expect(tutorSecret.map((hit) => hit.id)).toEqual([ids.privateTutor]);
      expect(adminOnboarding.map((hit) => hit.id)).toEqual([ids.teamDraft]);
      expect(studentOnboarding).toEqual([]);
      expect(studentRefund.map((hit) => hit.id)).toEqual([ids.memberPublished]);
      expect(studentRefund[0].snippet).toContain('<mark>');
    });

    it('shows a student only the spaces they can read', async () => {
      const studentSpaces = await listPublicApiKbSpacesService(orgA, ids.studentA);

      expect(studentSpaces.map((space) => space.id)).toEqual([ids.memberSpace]);
      await expectStatus(getPublicApiKbSpaceService(orgA, ids.studentA, { spaceId: ids.teamSpace }), 404);
      await expectStatus(getPublicApiKbSpaceService(orgA, ids.adminA, { spaceId: ids.bSpace }), 404);
    });
  });

  describe('writing', () => {
    it('refuses space changes from students and across organizations', async () => {
      await expectStatus(
        updatePublicApiKbSpaceService(orgA, ids.studentA, { spaceId: ids.teamSpace }, { name: 'X' }),
        403
      );
      await expectStatus(updatePublicApiKbSpaceService(orgA, ids.adminA, { spaceId: ids.bSpace }, { name: 'X' }), 404);
    });

    it('creates a page with an HTML body as one text block, then replaces the body', async () => {
      const created = await createPublicApiKbPageService(orgA, ids.tutorA, {
        title: 'Grading guide',
        content: '<p>Grade within <strong>two days</strong>.</p><script>alert(1)</script>',
        spaceId: ids.teamSpace
      });

      expect(created).toMatchObject({ status: 'draft', spaceId: ids.teamSpace, isPrivate: false });
      expect(created.blocks).toHaveLength(1);
      expect(created.blocks[0].content).toContain('two days');
      expect(created.blocks[0].content).not.toContain('<script>');
      expect(created.plainText).toContain('Grade within two days');

      const updated = await updatePublicApiKbPageService(
        orgA,
        ids.tutorA,
        { pageId: created.id },
        { title: 'Grading rules', content: '<p>Grade within one day.</p>' }
      );

      expect(updated.title).toBe('Grading rules');
      expect(updated.blocks).toHaveLength(1);
      expect(updated.plainText).toContain('one day');

      const published = await publishPublicApiKbPageService(orgA, ids.tutorA, { pageId: created.id });
      expect(published.status).toBe('published');
    });

    it('refuses to replace the body of a page with non-text blocks', async () => {
      const created = await createPublicApiKbPageService(orgA, ids.writerA, { title: 'Rich', spaceId: ids.teamSpace });
      const [block] = await db
        .insert(schema.block)
        .values({ organizationId: orgA, type: 'image', data: { url: 'https://example.com/a.png' } })
        .returning();
      await db.insert(schema.blockPlacement).values({ blockId: block.id, kbPageId: created.id, position: 'a0' });

      await expectStatus(
        updatePublicApiKbPageService(orgA, ids.writerA, { pageId: created.id }, { content: '<p>x</p>' }),
        409
      );
    });

    it('replaces a body spread over several text blocks with one block', async () => {
      const created = await createPublicApiKbPageService(orgA, ids.writerA, {
        title: 'Two notes',
        content: '<p>First.</p>',
        spaceId: ids.teamSpace
      });
      const [secondNote] = await db
        .insert(schema.block)
        .values({ organizationId: orgA, type: 'note', data: {} })
        .returning();
      await db.insert(schema.blockPlacement).values({ blockId: secondNote.id, kbPageId: created.id, position: 'z0' });

      const updated = await updatePublicApiKbPageService(
        orgA,
        ids.writerA,
        { pageId: created.id },
        { content: '<p>Only body.</p>' }
      );

      expect(updated.blocks).toHaveLength(1);
      expect(updated.blocks[0].content).toContain('Only body.');
      expect(updated.plainText).toBe('Only body.');
    });

    it('keeps students out of spaces and other people pages', async () => {
      await expectStatus(
        createPublicApiKbPageService(orgA, ids.studentA, { title: 'Mine', spaceId: ids.memberSpace }),
        403
      );
      await expectStatus(
        updatePublicApiKbPageService(orgA, ids.studentA, { pageId: ids.memberPublished }, { title: 'Hacked' }),
        404
      );
      await expectStatus(publishPublicApiKbPageService(orgA, ids.adminB, { pageId: ids.teamDraft }), 403);

      const own = await createPublicApiKbPageService(orgA, ids.studentA, { title: 'My notes' });
      expect(own.isPrivate).toBe(true);
    });

    it('moves a page to the trash and lets only its owner restore it', async () => {
      await deletePublicApiKbPageService(orgA, ids.tutorA, { pageId: ids.teamDraft });

      expect(await listIds(orgA, ids.adminA, { inTrash: true })).toEqual([ids.teamDraft]);
      expect(await listIds(orgA, ids.tutorA, { inTrash: true })).toEqual([]);
      await expectStatus(restorePublicApiKbPageService(orgA, ids.tutorA, { pageId: ids.teamDraft }), 404);
      await expectStatus(restorePublicApiKbPageService(orgB, ids.adminB, { pageId: ids.teamDraft }), 404);

      const restored = await restorePublicApiKbPageService(orgA, ids.adminA, { pageId: ids.teamDraft });
      expect(restored.deletedAt).toBeNull();
    });

    it('merges help center settings for admins only', async () => {
      await expectStatus(updatePublicApiKbSiteSettingsService(orgA, ids.tutorA, { layout: 'docs' }), 403);

      const updated = await updatePublicApiKbSiteSettingsService(orgA, ids.adminA, {
        layout: 'docs',
        home: { greeting: false }
      });
      const read = await getPublicApiKbSiteSettingsService(orgA, ids.studentA);

      expect(updated).toMatchObject({ layout: 'docs', home: { greeting: false, colorfulTopics: true } });
      expect(read).toEqual(updated);
      await expectStatus(getPublicApiKbSiteSettingsService(orgA, ids.outsider), 403);
    });

    it('changes the help site address and feature toggles field by field', async () => {
      const updated = await updatePublicApiKbSiteSettingsService(orgA, ids.adminA, {
        address: { path: 'Support' },
        features: { askAi: true }
      });

      expect(updated.address).toEqual({ path: 'support', name: null });
      expect(updated.features).toEqual({ askAi: true, relatedCourses: true, showUpdated: true });

      const renamed = await updatePublicApiKbSiteSettingsService(orgA, ids.adminA, { address: { name: 'Help desk' } });
      expect(renamed.address).toEqual({ path: 'support', name: 'Help desk' });
      expect(renamed.features.askAi).toBe(true);
    });

    it('keeps both of two help center updates sent at the same time', async () => {
      await Promise.all([
        updatePublicApiKbSiteSettingsService(orgA, ids.adminA, { layout: 'section' }),
        updatePublicApiKbSiteSettingsService(orgA, ids.adminA, { home: { colorfulTopics: false } })
      ]);

      const read = await getPublicApiKbSiteSettingsService(orgA, ids.adminA);
      expect(read).toMatchObject({ layout: 'section', home: { greeting: false, colorfulTopics: false } });
    });
  });
});
