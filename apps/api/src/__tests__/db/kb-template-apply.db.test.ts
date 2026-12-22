import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getKbPageById, listKbPageChildren } from '@cio/db/queries/kb';
import { createKbPageBlock, getKbPageBlocks } from '@cio/core/services/block/kb-page-block';
import { ROLE } from '@cio/utils/constants/roles';
import { createKbPageFromCourseTemplateService, createKbPageFromTemplateService } from '@api/services/kb/kb';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('Knowledge Base templates applied to an open page (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgA = randomUUID();
  const orgB = randomUUID();
  const userIds: string[] = [];
  const ids: Record<string, string> = {};

  const createProfile = async (label: string) => {
    const email = `${label}-${runId}@kb-template.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${runId}`, email });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const createPage = async (values: Partial<typeof schema.kbPage.$inferInsert> & { title: string }) => {
    const [row] = await db
      .insert(schema.kbPage)
      .values({ organizationId: orgA, ownerId: ids.admin, origin: 'organization', ...values })
      .returning();

    return row.id;
  };

  const createEmptySpacePage = (title = 'Untitled') =>
    createPage({ title, visibility: 'team', spaceId: ids.handbook, parentId: ids.introduction, status: 'draft' });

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
      { id: orgA, name: `KB template A ${runId}`, siteName: `kb-template-a-${runId}` },
      { id: orgB, name: `KB template B ${runId}`, siteName: `kb-template-b-${runId}` }
    ]);
    await db.insert(schema.organizationPlan).values([
      { orgId: orgA, planName: 'GROWTH', isActive: true },
      { orgId: orgB, planName: 'GROWTH', isActive: true }
    ]);

    ids.admin = await createProfile('admin');
    ids.student = await createProfile('student');
    ids.adminB = await createProfile('admin-b');
    await db.insert(schema.organizationmember).values([
      { organizationId: orgA, profileId: ids.admin, roleId: ROLE.ADMIN, status: 'ACTIVE' },
      { organizationId: orgA, profileId: ids.student, roleId: ROLE.STUDENT, status: 'ACTIVE' },
      { organizationId: orgB, profileId: ids.adminB, roleId: ROLE.ADMIN, status: 'ACTIVE' }
    ]);

    const [handbook] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgA, name: 'Handbook', visibility: 'team' })
      .returning();
    ids.handbook = handbook.id;
    ids.introduction = await createPage({ title: 'Introduction', visibility: 'team', spaceId: ids.handbook });

    ids.template = await createPage({ title: 'Onboarding template', isTemplate: true, icon: '🧭' });
    await createKbPageBlock(ids.template, { type: 'note', data: {}, content: '<p>Template body</p>' });
    ids.templateChild = await createPage({ title: 'Template checklist', parentId: ids.template });
  });

  afterAll(async () => {
    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, [orgA, orgB]));
    await db.delete(schema.block).where(inArray(schema.block.organizationId, [orgA, orgB]));
    await db.delete(schema.kbSpace).where(inArray(schema.kbSpace.organizationId, [orgA, orgB]));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, [orgA, orgB]));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, [orgA, orgB]));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgA, orgB]));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('fills the open page from a course template and keeps its space, parent and draft status', async () => {
    const targetId = await createEmptySpacePage();

    const result = await createKbPageFromCourseTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateId: 'cohort_bootcamp',
      targetKbPageId: targetId
    });

    expect(result.rootKbPage.id).toBe(targetId);
    const target = await getKbPageById(targetId);
    expect(target).toMatchObject({
      title: 'Cohort Bootcamp',
      icon: '🚀',
      spaceId: ids.handbook,
      parentId: ids.introduction,
      visibility: 'team',
      status: 'draft'
    });

    const blocks = await getKbPageBlocks(targetId);
    expect(blocks).toHaveLength(1);

    const children = await listKbPageChildren(targetId);
    expect(children.map((child) => child.title)).toEqual([
      'Week 1 — Kickoff & Goals',
      'Week 2 — Core Skills',
      'Week 3 — Projects',
      'Week 4 — Demo & Retrospective'
    ]);
    expect(children.every((child) => child.spaceId === ids.handbook && child.visibility === 'team')).toBe(true);
  });

  it('keeps a title the author already typed', async () => {
    const targetId = await createEmptySpacePage('Friendly');

    await createKbPageFromCourseTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateId: 'single_workshop',
      targetKbPageId: targetId,
      keepTitle: true
    });

    expect((await getKbPageById(targetId))?.title).toBe('Friendly');
  });

  it('copies an organization template’s blocks, icon and sub-pages into the open page', async () => {
    const targetId = await createEmptySpacePage();

    const result = await createKbPageFromTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateKbPageId: ids.template,
      targetKbPageId: targetId
    });

    expect(result.id).toBe(targetId);
    expect(result).toMatchObject({
      title: 'Onboarding template',
      icon: '🧭',
      spaceId: ids.handbook,
      isTemplate: false
    });

    const blocks = await getKbPageBlocks(targetId);
    expect(blocks.map((block) => block.contents)).toEqual([expect.objectContaining({ en: '<p>Template body</p>' })]);

    const children = await listKbPageChildren(targetId);
    expect(children).toHaveLength(1);
    expect(children[0]).toMatchObject({ title: 'Template checklist', spaceId: ids.handbook, isTemplate: false });
  });

  it('refuses a page that already has content', async () => {
    const targetId = await createEmptySpacePage();
    await createKbPageBlock(targetId, { type: 'note', data: {}, content: '<p>Already written</p>' });

    await expect(
      createKbPageFromCourseTemplateService(ids.admin, orgA, ROLE.ADMIN, {
        organizationId: orgA,
        templateId: 'blank_course',
        targetKbPageId: targetId
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('rejects a student and an admin of another organization', async () => {
    const targetId = await createEmptySpacePage();

    await expect(
      createKbPageFromCourseTemplateService(ids.student, orgA, ROLE.STUDENT, {
        organizationId: orgA,
        templateId: 'blank_course',
        targetKbPageId: targetId
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      createKbPageFromCourseTemplateService(ids.adminB, orgB, ROLE.ADMIN, {
        organizationId: orgB,
        templateId: 'blank_course',
        targetKbPageId: targetId
      })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(await getKbPageBlocks(targetId)).toHaveLength(0);
  });

  it('creates a new page in the named space when no page is open', async () => {
    const result = await createKbPageFromCourseTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateId: 'single_workshop',
      spaceId: ids.handbook
    });

    expect(result.rootKbPage).toMatchObject({ spaceId: ids.handbook, visibility: 'team', parentId: null });
  });
});
