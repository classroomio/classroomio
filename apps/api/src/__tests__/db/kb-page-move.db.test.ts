import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants/roles';
import { getKbPageById } from '@cio/db/queries/kb';
import { updateKbPageService } from '@api/services/kb/kb';
import { updatePublicApiKbPageService } from '@api/services/v1/kb';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);
const OLD_EDIT = '2026-01-01T00:00:00.000Z';

async function expectStatus(promise: Promise<unknown>, status: number) {
  await expect(promise).rejects.toMatchObject({ statusCode: status });
}

describe.skipIf(!shouldRun)('Knowledge Base page moves (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgId = randomUUID();
  const userIds: string[] = [];
  const ids: Record<string, string> = {};

  const createProfile = async (label: string, roleId: number) => {
    const email = `${label}-${runId}@kb-move.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${runId}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: userRow.id, roleId, status: 'ACTIVE' });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const createPage = async (values: Partial<typeof schema.kbPage.$inferInsert> & { title: string }) => {
    const [row] = await db
      .insert(schema.kbPage)
      .values({
        organizationId: orgId,
        ownerId: ids.admin,
        origin: 'organization',
        visibility: 'team',
        spaceId: ids.spaceA,
        updatedAt: OLD_EDIT,
        ...values
      })
      .returning();

    return row.id;
  };

  const childOrder = async (filter: (page: typeof schema.kbPage.$inferSelect) => boolean) => {
    const pages = await db
      .select()
      .from(schema.kbPage)
      .where(inArray(schema.kbPage.organizationId, [orgId]));

    return pages
      .filter((page) => !page.deletedAt && filter(page))
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((page) => page.title);
  };

  const move = (
    kbPageId: string,
    data: Parameters<typeof updateKbPageService>[4],
    userId = ids.admin,
    roleId: number = ROLE.ADMIN
  ) => updateKbPageService(orgId, userId, roleId, kbPageId, data);

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.organization).values({ id: orgId, name: `KB move ${runId}`, siteName: `kb-move-${runId}` });

    ids.admin = await createProfile('admin', ROLE.ADMIN);
    ids.student = await createProfile('student', ROLE.STUDENT);

    const [spaceA, spaceB] = await db
      .insert(schema.kbSpace)
      .values([
        { organizationId: orgId, name: 'A', slug: 'a', visibility: 'team', sortOrder: 0 },
        { organizationId: orgId, name: 'B', slug: 'b', visibility: 'team', sortOrder: 1 }
      ])
      .returning();
    ids.spaceA = spaceA.id;
    ids.spaceB = spaceB.id;

    ids.one = await createPage({ title: 'one' });
    ids.two = await createPage({ title: 'two' });
    ids.three = await createPage({ title: 'three' });
    ids.oneChild = await createPage({ title: 'one-child', parentId: ids.one });
    ids.oneGrandchild = await createPage({ title: 'one-grandchild', parentId: ids.oneChild });
    ids.bFirst = await createPage({ title: 'b-first', spaceId: ids.spaceB });
    ids.privatePage = await createPage({ title: 'private', visibility: 'private', spaceId: null });
    ids.studentPage = await createPage({
      title: 'student-private',
      visibility: 'private',
      spaceId: null,
      ownerId: ids.student
    });
  });

  afterAll(async () => {
    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, [orgId]));
    await db.delete(schema.kbSpace).where(inArray(schema.kbSpace.organizationId, [orgId]));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, [orgId]));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgId]));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('puts a page at a position among its siblings and keeps its last edit', async () => {
    await move(ids.three, { sortOrder: 0 });

    const topLevel = await childOrder((page) => page.spaceId === ids.spaceA && page.parentId === null);
    expect(topLevel).toEqual(['three', 'one', 'two']);

    const moved = await getKbPageById(ids.three);
    expect(new Date(moved!.updatedAt).toISOString()).toBe(OLD_EDIT);
  });

  it('nests a page under another at a position', async () => {
    await move(ids.two, { parentId: ids.one, sortOrder: 0 });

    expect(await childOrder((page) => page.parentId === ids.one)).toEqual(['two', 'one-child']);
    expect(await childOrder((page) => page.spaceId === ids.spaceA && page.parentId === null)).toEqual(['three', 'one']);
  });

  it('moves a page with its subpages to the top level of another space', async () => {
    await move(ids.one, { spaceId: ids.spaceB, sortOrder: 0 });

    expect(await childOrder((page) => page.spaceId === ids.spaceB && page.parentId === null)).toEqual([
      'one',
      'b-first'
    ]);
    const grandchild = await getKbPageById(ids.oneGrandchild);
    expect(grandchild?.spaceId).toBe(ids.spaceB);
  });

  it('refuses a move under the page own descendant', async () => {
    await expectStatus(move(ids.one, { parentId: ids.oneGrandchild }), 400);
  });

  it('refuses spaceId with a parent, private pages into spaces, and students into spaces', async () => {
    await expectStatus(move(ids.three, { spaceId: ids.spaceB, parentId: ids.one }), 400);
    await expectStatus(move(ids.privatePage, { spaceId: ids.spaceB }), 400);
    await expectStatus(move(ids.studentPage, { spaceId: ids.spaceB }, ids.student, ROLE.STUDENT), 400);
    await expectStatus(move(ids.three, { spaceId: ids.spaceB }, ids.student, ROLE.STUDENT), 404);
  });

  it('refuses a space from another organization', async () => {
    const otherOrg = randomUUID();
    await db
      .insert(schema.organization)
      .values({ id: otherOrg, name: `Other ${runId}`, siteName: `kb-move-o-${runId}` });
    const [foreign] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: otherOrg, name: 'Foreign', slug: 'foreign', visibility: 'team' })
      .returning();

    try {
      await expectStatus(move(ids.three, { spaceId: foreign.id }), 404);
    } finally {
      await db.delete(schema.kbSpace).where(inArray(schema.kbSpace.id, [foreign.id]));
      await db.delete(schema.organization).where(inArray(schema.organization.id, [otherOrg]));
    }
  });

  it('saves concurrent reorders under one parent without losing either', async () => {
    const parent = await createPage({ title: 'race-parent' });
    const first = await createPage({ title: 'race-a', parentId: parent, sortOrder: 0 });
    const second = await createPage({ title: 'race-b', parentId: parent, sortOrder: 1 });
    await createPage({ title: 'race-c', parentId: parent, sortOrder: 2 });

    await Promise.all([move(first, { sortOrder: 2 }), move(second, { sortOrder: 2 })]);

    const children = await db
      .select()
      .from(schema.kbPage)
      .where(inArray(schema.kbPage.parentId, [parent]));
    const sortOrders = children.map((page) => page.sortOrder).sort();

    expect(sortOrders).toEqual([0, 1, 2]);
    expect(children.find((page) => page.title === 'race-c')?.sortOrder).toBe(0);
  });

  it('takes a position through the public API', async () => {
    const updated = await updatePublicApiKbPageService(orgId, ids.admin, { pageId: ids.bFirst }, { sortOrder: 0 });

    expect(updated.sortOrder).toBe(0);
    expect(await childOrder((page) => page.spaceId === ids.spaceB && page.parentId === null)).toEqual([
      'b-first',
      'one'
    ]);
  });
});
