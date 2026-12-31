import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getKbPageById, listKbPageChildren } from '@cio/db/queries/kb';
import { createKbPageBlock, getKbPageBlocks, updateKbPageBlockLocale } from '@cio/core/services/block/kb-page-block';
import { getKbPageVersionHistory } from '@cio/db/queries/kb';
import { ROLE } from '@cio/utils/constants/roles';
import {
  createKbPageFromBuiltInTemplateService,
  createKbPageFromTemplateService,
  restoreKbPageVersionService
} from '@api/services/kb/kb';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('Knowledge Base templates and block page history (database)', () => {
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
      .values({ organizationId: orgA, name: 'Handbook', slug: 'handbook', visibility: 'team' })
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

    const result = await createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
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

  it('writes the template’s cover and rich content into the page and every sub-page', async () => {
    const targetId = await createEmptySpacePage();

    await createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateId: 'api_integration_guide',
      targetKbPageId: targetId
    });

    const target = await getKbPageById(targetId);
    expect(target?.coverImageUrl).toContain('images.unsplash.com');
    expect(target?.content).toContain('<pre><code class="language-bash">');

    const children = await listKbPageChildren(targetId);
    expect(children.map((child) => child.title)).toEqual([
      'Authentication',
      'Endpoints',
      'Webhooks',
      'Errors & rate limits'
    ]);

    for (const child of children) {
      const childBlocks = await getKbPageBlocks(child.id);
      expect(childBlocks).toHaveLength(1);
      expect(child.icon).toBeTruthy();
    }
  });

  it('keeps a title the author already typed', async () => {
    const targetId = await createEmptySpacePage('Friendly');

    await createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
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
      createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
        organizationId: orgA,
        templateId: 'blank_course',
        targetKbPageId: targetId
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('lets only one of two simultaneous template fills add content', async () => {
    const targetId = await createEmptySpacePage();
    const applyTemplate = () =>
      createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
        organizationId: orgA,
        templateId: 'cohort_bootcamp',
        targetKbPageId: targetId
      });

    const results = await Promise.allSettled([applyTemplate(), applyTemplate()]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: { statusCode: 409 } });
    expect(await getKbPageBlocks(targetId)).toHaveLength(1);
    expect(await listKbPageChildren(targetId)).toHaveLength(4);
  });

  it('rejects a student and an admin of another organization', async () => {
    const targetId = await createEmptySpacePage();

    await expect(
      createKbPageFromBuiltInTemplateService(ids.student, orgA, ROLE.STUDENT, {
        organizationId: orgA,
        templateId: 'blank_course',
        targetKbPageId: targetId
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      createKbPageFromBuiltInTemplateService(ids.adminB, orgB, ROLE.ADMIN, {
        organizationId: orgB,
        templateId: 'blank_course',
        targetKbPageId: targetId
      })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(await getKbPageBlocks(targetId)).toHaveLength(0);
  });

  it('creates a new page in the named space when no page is open', async () => {
    const result = await createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateId: 'single_workshop',
      spaceId: ids.handbook
    });

    expect(result.rootKbPage).toMatchObject({ spaceId: ids.handbook, visibility: 'team', parentId: null });
  });

  it('writes the FAQ template as notes and accordions, and keeps the answers searchable', async () => {
    const result = await createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateId: 'product_faq',
      spaceId: ids.handbook
    });

    const blocks = await getKbPageBlocks(result.rootKbPage.id);
    const blockTypes = blocks.map((block) => block.type);
    const accordions = blocks.filter((block) => block.type === 'accordion');
    const page = await getKbPageById(result.rootKbPage.id);

    expect(blockTypes).toEqual(['note', 'accordion', 'note', 'accordion', 'note', 'accordion', 'note']);
    expect(accordions.map((block) => (block.data as { items: unknown[] }).items.length)).toEqual([2, 2, 1]);
    expect(page?.plainText).toContain('When am I charged?');
    expect(page?.plainText).toContain('annual billing gives you 2 months free');
  });

  it('creates a private page when the destination is Private, even when new pages default to a space', async () => {
    await db
      .update(schema.organization)
      .set({ settings: { kb: { defaultVisibility: 'team' } } })
      .where(eq(schema.organization.id, orgA));

    const builtIn = await createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateId: 'single_workshop',
      spaceId: null
    });
    const saved = await createKbPageFromTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateKbPageId: ids.template,
      spaceId: null
    });

    expect(builtIn.rootKbPage).toMatchObject({ spaceId: null, visibility: 'private' });
    expect(builtIn.children.every((child) => child.spaceId === null && child.visibility === 'private')).toBe(true);
    expect(saved).toMatchObject({ spaceId: null, visibility: 'private' });
  });

  it('creates a page in a public help-center space as an unpublished draft', async () => {
    const [helpCenter] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgA, name: 'Help center', slug: 'help-center', visibility: 'anyone' })
      .returning();

    const builtIn = await createKbPageFromBuiltInTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateId: 'single_workshop',
      spaceId: helpCenter.id
    });
    const saved = await createKbPageFromTemplateService(ids.admin, orgA, ROLE.ADMIN, {
      organizationId: orgA,
      templateKbPageId: ids.template,
      spaceId: helpCenter.id
    });
    const savedChildren = await listKbPageChildren(saved.id);

    expect(builtIn.rootKbPage).toMatchObject({ spaceId: helpCenter.id, status: 'draft' });
    expect(builtIn.children.length).toBeGreaterThan(0);
    expect(builtIn.children.every((child) => child.status === 'draft')).toBe(true);
    expect(saved).toMatchObject({ spaceId: helpCenter.id, status: 'draft' });
    expect(savedChildren.every((child) => child.status === 'draft')).toBe(true);
  });

  it('records block edits as page versions, merging quick edits by the same person', async () => {
    const pageId = await createEmptySpacePage('History');
    const block = await createKbPageBlock(
      pageId,
      { type: 'note', data: {}, content: '<p>First</p>' },
      { actorProfileId: ids.admin }
    );
    const afterCreate = await getKbPageVersionHistory(pageId, 10);
    expect(afterCreate).toHaveLength(1);
    expect(afterCreate[0]).toMatchObject({ oldContent: '', newContent: '<p>First</p>', changeSource: 'blocks' });

    const edited = await updateKbPageBlockLocale(
      pageId,
      block.id,
      'en',
      { content: '<p>Second</p>', expectedVersion: block.version },
      { actorProfileId: ids.admin }
    );
    const afterEdit = await getKbPageVersionHistory(pageId, 10);
    expect(afterEdit).toHaveLength(1);
    expect(afterEdit[0]).toMatchObject({ oldContent: '', newContent: '<p>Second</p>' });

    await updateKbPageBlockLocale(
      pageId,
      block.id,
      'en',
      { content: '<p>Third</p>', expectedVersion: edited.version },
      { actorProfileId: ids.student }
    );
    const afterOtherAuthor = await getKbPageVersionHistory(pageId, 10);
    expect(afterOtherAuthor).toHaveLength(2);
    expect(afterOtherAuthor[0]).toMatchObject({
      oldContent: '<p>Second</p>',
      newContent: '<p>Third</p>',
      changedBy: ids.student
    });
  });

  it('restores a version of a block page into its text', async () => {
    const pageId = await createEmptySpacePage('Restore');
    const block = await createKbPageBlock(
      pageId,
      { type: 'note', data: {}, content: '<p>Original</p>' },
      { actorProfileId: ids.admin }
    );
    const [original] = await getKbPageVersionHistory(pageId, 10);
    await updateKbPageBlockLocale(
      pageId,
      block.id,
      'en',
      { content: '<p>Changed</p>', expectedVersion: block.version },
      { actorProfileId: ids.student }
    );

    const restored = await restoreKbPageVersionService(orgA, ids.admin, ROLE.ADMIN, pageId, original.id);

    expect(restored.content).toBe('<p>Original</p>');
    const blocks = await getKbPageBlocks(pageId);
    expect(blocks.map((item) => item.contents.en)).toEqual(['<p>Original</p>']);
  });
});
