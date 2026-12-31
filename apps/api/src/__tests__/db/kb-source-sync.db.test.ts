import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import {
  createKbSource,
  createKbSourceRun,
  deleteKbSource,
  getKbPageSyncedFrom,
  listKbSourceRunItems,
  upsertKbSourceContainers,
  updateKbSourceContainerSelection
} from '@cio/db/queries/kb';
import { getKbPageBlocks } from '@cio/core/services/block/kb-page-block';
import { runKbSourceSync } from '@cio/core/services/kb-sources/sync';
import type { KbSourceConnector, KbSourceContentPart, KbSourceExternalPage } from '@cio/core/services/kb-sources/types';
import type { KbSourceMediaStore } from '@cio/core/services/kb-sources/media';
import { ROLE } from '@cio/utils/constants/roles';

import { assertKbPageNotSynced } from '@api/services/kb/access';
import { detachKbPageService, updateKbSourceService } from '@api/services/kb/sources';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

function fakeConnector(
  pages: KbSourceExternalPage[],
  bodies: Record<string, KbSourceContentPart[]>,
  restricted: string[] = []
) {
  const fetched: string[] = [];
  const connector: KbSourceConnector = {
    provider: 'confluence',
    listContainers: async () => [
      { externalId: 'space-1', name: 'Field Operations', url: null, pageCount: pages.length }
    ],
    listPages: async () => pages,
    isRestricted: async (page) => restricted.includes(page.externalId),
    fetchContent: async (page) => {
      fetched.push(page.externalId);

      return bodies[page.externalId] ?? [];
    }
  };

  return { connector, fetched };
}

const page = (
  externalId: string,
  parentExternalId: string | null,
  version: string,
  title = externalId
): KbSourceExternalPage => ({
  externalId,
  containerExternalId: 'space-1',
  parentExternalId,
  title,
  url: `https://halden.atlassian.net/wiki/pages/${externalId}`,
  version,
  position: 0
});

const html = (value: string): KbSourceContentPart => ({ kind: 'html', html: value });

const fakeMedia: KbSourceMediaStore = async (part) =>
  part.kind === 'image'
    ? { block: { type: 'image', data: { url: 'https://media.test/org/diagram.png', alt: part.alt, fit: 'natural' } } }
    : { skipped: 'file is larger than 25 MB' };

describe.skipIf(!shouldRun)('kb source sync (database)', () => {
  const organizationIds: string[] = [];
  const userIds: string[] = [];

  afterEach(async () => {
    if (organizationIds.length)
      await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    if (userIds.length) await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    if (userIds.length) await db.delete(schema.user).where(inArray(schema.user.id, userIds));
    organizationIds.length = 0;
    userIds.length = 0;
  });

  async function setup() {
    const label = `kb-source-${randomUUID()}`;
    const [organization] = await db.insert(schema.organization).values({ name: label }).returning();
    const [user] = await db
      .insert(schema.user)
      .values({ name: label, email: `${label}@example.com`, emailVerified: true })
      .returning();
    await db.insert(schema.profile).values({ id: user!.id, fullname: label, username: label });
    organizationIds.push(organization!.id);
    userIds.push(user!.id);

    const source = await createKbSource({
      organizationId: organization!.id,
      provider: 'confluence',
      accountName: 'halden.atlassian.net',
      accountUrl: 'https://halden.atlassian.net',
      externalAccountId: 'cloud-1',
      accessTokenEncrypted: 'unused',
      createdBy: user!.id
    });
    await upsertKbSourceContainers(source.id, [
      { externalId: 'space-1', name: 'Field Operations', externalUrl: null, pageCount: 4 }
    ]);
    await updateKbSourceContainerSelection(source.id, [{ externalId: 'space-1', isSynced: true, targetSpaceId: null }]);

    return { organizationId: organization!.id, userId: user!.id, source };
  }

  async function run(
    sourceId: string,
    kind: 'import' | 'sync',
    connector: KbSourceConnector,
    storeMedia: KbSourceMediaStore = fakeMedia
  ) {
    const created = await createKbSourceRun({
      sourceId,
      kind,
      trigger: kind === 'import' ? 'initial' : 'manual',
      triggeredBy: null
    });
    await runKbSourceSync(created!.id, { connector, storeMedia });
    const [row] = await db.select().from(schema.kbSourceRun).where(eq(schema.kbSourceRun.id, created!.id));
    const items = await listKbSourceRunItems([created!.id]);

    return { run: row!, items };
  }

  async function pagesBySource(sourceId: string) {
    return db
      .select({
        id: schema.kbPage.id,
        title: schema.kbPage.title,
        parentId: schema.kbPage.parentId,
        deletedAt: schema.kbPage.deletedAt,
        sortOrder: schema.kbPage.sortOrder,
        externalId: schema.kbPageSource.externalId,
        visibility: schema.kbPage.visibility
      })
      .from(schema.kbPageSource)
      .innerJoin(schema.kbPage, eq(schema.kbPage.id, schema.kbPageSource.kbPageId))
      .where(eq(schema.kbPageSource.sourceId, sourceId));
  }

  it('imports the tree, stores media as blocks, and skips restricted pages with their children', async () => {
    const { source } = await setup();
    const { connector } = fakeConnector(
      [
        page('safety', null, '1', 'Safety'),
        page('lockout', 'safety', '12', 'Lockout/tagout'),
        page('secret', 'safety', '1'),
        page('secret-child', 'secret', '1')
      ],
      {
        safety: [html('<p>Safety first</p>')],
        lockout: [
          html('<h2>Before you start</h2><script>alert(1)</script>'),
          { kind: 'image', ref: 'attachment:diagram.png', revision: '12', alt: 'Diagram', download: async () => null },
          { kind: 'file', ref: 'attachment:big.pdf', revision: '12', name: 'big.pdf', download: async () => null }
        ]
      },
      ['secret']
    );

    const { run: importRun, items } = await run(source.id, 'import', connector);
    expect(importRun.status).toBe('succeeded');
    expect(importRun).toMatchObject({ createdCount: 2, skippedCount: 2, pagesTotal: 4 });
    expect(items.map((item) => [item.title, item.action])).toEqual([
      ['Safety', 'created'],
      ['Lockout/tagout', 'created'],
      ['secret', 'skipped'],
      ['secret-child', 'skipped']
    ]);
    expect(items[1]!.detail).toBe('big.pdf: file is larger than 25 MB');

    const pages = await pagesBySource(source.id);
    const safety = pages.find((row) => row.externalId === 'safety')!;
    const lockout = pages.find((row) => row.externalId === 'lockout')!;
    expect(lockout.parentId).toBe(safety.id);
    expect(lockout.visibility).toBe('team');

    const blocks = await getKbPageBlocks(lockout.id);
    expect(blocks.map((block) => block.type)).toEqual(['note', 'image']);
    expect(JSON.stringify(blocks)).not.toContain('<script>');

    const syncedFrom = await getKbPageSyncedFrom(lockout.id);
    expect(syncedFrom).toMatchObject({
      provider: 'confluence',
      externalPath: 'Field Operations › Safety › Lockout/tagout'
    });

    const [sourceRow] = await db.select().from(schema.kbSource).where(eq(schema.kbSource.id, source.id));
    expect(sourceRow!.status).toBe('synced');
    expect(sourceRow!.lastSyncedAt).not.toBeNull();
    expect(sourceRow!.nextSyncAt).not.toBeNull();
  });

  it('syncs only what changed, trashes pages deleted upstream, and refuses a second active run', async () => {
    const { source } = await setup();
    const first = fakeConnector([page('a', null, '1', 'A'), page('b', 'a', '1', 'B')], {
      a: [html('<p>A</p>')],
      b: [html('<p>B</p>')]
    });
    await run(source.id, 'import', first.connector);

    const second = fakeConnector([page('a', null, '2', 'A renamed')], { a: [html('<p>A, version two</p>')] });
    const { run: syncRun, items } = await run(source.id, 'sync', second.connector);
    expect(second.fetched).toEqual(['a']);
    expect(syncRun).toMatchObject({ updatedCount: 1, removedCount: 1, createdCount: 0 });
    expect(items.map((item) => [item.title, item.action, item.detail])).toEqual([
      ['A renamed', 'updated', null],
      ['B', 'removed', 'Deleted in the source']
    ]);

    const pages = await pagesBySource(source.id);
    expect(pages.find((row) => row.externalId === 'b')!.deletedAt).not.toBeNull();
    const versions = await db
      .select()
      .from(schema.kbPageVersion)
      .where(eq(schema.kbPageVersion.kbPageId, pages.find((row) => row.externalId === 'a')!.id));
    expect(versions.map((version) => version.changeSource)).toEqual(['sync']);

    const third = fakeConnector([page('a', null, '2', 'A renamed')], {});
    const { items: quietItems } = await run(source.id, 'sync', third.connector);
    expect(third.fetched).toEqual([]);
    expect(quietItems).toEqual([]);

    const active = await createKbSourceRun({ sourceId: source.id, kind: 'sync', trigger: 'manual', triggeredBy: null });
    expect(active).not.toBeNull();
    const duplicate = await createKbSourceRun({
      sourceId: source.id,
      kind: 'sync',
      trigger: 'manual',
      triggeredBy: null
    });
    expect(duplicate).toBeNull();
  });

  it('keeps synced pages read-only until detached, and disconnect keeps every page', async () => {
    const { source, organizationId, userId } = await setup();
    const { connector } = fakeConnector([page('a', null, '1', 'A'), page('b', null, '1', 'B')], {
      a: [html('<p>A</p>')],
      b: [html('<p>B</p>')]
    });
    await run(source.id, 'import', connector);
    const pages = await pagesBySource(source.id);
    const pageA = pages.find((row) => row.externalId === 'a')!;

    await expect(assertKbPageNotSynced(pageA.id)).rejects.toMatchObject({ code: 'KB_PAGE_SYNCED', statusCode: 409 });

    await detachKbPageService(organizationId, userId, ROLE.ADMIN, pageA.id);
    await expect(assertKbPageNotSynced(pageA.id)).resolves.toBeUndefined();
    await expect(detachKbPageService(organizationId, userId, ROLE.ADMIN, pageA.id)).rejects.toMatchObject({
      code: 'KB_PAGE_NOT_SYNCED'
    });

    const detached = await deleteKbSource(organizationId, source.id);
    expect(detached).toBe(1);
    const remaining = await db
      .select()
      .from(schema.kbPage)
      .where(
        inArray(
          schema.kbPage.id,
          pages.map((row) => row.id)
        )
      );
    expect(remaining).toHaveLength(2);
    expect(await getKbPageSyncedFrom(pages.find((row) => row.externalId === 'b')!.id)).toBeNull();
  });

  it('leaves a detached page alone on the next sync instead of importing it again', async () => {
    const { source, organizationId, userId } = await setup();
    const first = fakeConnector([page('a', null, '1', 'A')], { a: [html('<p>A</p>')] });
    await run(source.id, 'import', first.connector);
    const [pageA] = await pagesBySource(source.id);
    await detachKbPageService(organizationId, userId, ROLE.ADMIN, pageA!.id);

    const second = fakeConnector([page('a', null, '2', 'A upstream')], { a: [html('<p>A, version two</p>')] });
    const { run: syncRun, items } = await run(source.id, 'sync', second.connector);
    expect(second.fetched).toEqual([]);
    expect(items).toEqual([]);
    expect(syncRun).toMatchObject({ createdCount: 0, updatedCount: 0, removedCount: 0 });

    const pages = await pagesBySource(source.id);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ id: pageA!.id, title: 'A', deletedAt: null });
  });

  it('keeps a page whose restriction check failed and records the failure', async () => {
    const { source } = await setup();
    const first = fakeConnector([page('a', null, '1', 'A')], { a: [html('<p>A</p>')] });
    await run(source.id, 'import', first.connector);

    const flaky = fakeConnector([page('a', null, '1', 'A')], {});
    flaky.connector.isRestricted = async () => {
      throw new Error('Confluence restriction lookup failed with 500');
    };
    const { run: syncRun, items } = await run(source.id, 'sync', flaky.connector);
    expect(syncRun).toMatchObject({ status: 'succeeded', failedCount: 1, removedCount: 0 });
    expect(items.map((item) => item.action)).toEqual(['failed']);

    const [pageA] = await pagesBySource(source.id);
    expect(pageA!.deletedAt).toBeNull();
  });

  it('retries media that failed to download, and follows sibling reorders', async () => {
    const { source } = await setup();
    let downloadsWork = false;
    const flakyMedia: KbSourceMediaStore = async (part) =>
      downloadsWork
        ? { block: { type: 'image', data: { url: 'https://media.test/org/chart.png', alt: '', fit: 'natural' } } }
        : { skipped: `${part.kind} could not be downloaded`, retry: true };
    const body = {
      a: [
        html('<p>A</p>'),
        { kind: 'image', ref: 'chart', revision: '1', alt: '', download: async () => null } as KbSourceContentPart
      ]
    };
    const listed = [page('a', null, '1', 'A'), { ...page('b', null, '1', 'B'), position: 1 }];
    await run(source.id, 'import', fakeConnector(listed, body).connector, flakyMedia);
    const pageA = (await pagesBySource(source.id)).find((row) => row.externalId === 'a')!;
    expect((await getKbPageBlocks(pageA.id)).map((block) => block.type)).toEqual(['note']);

    downloadsWork = true;
    const reordered = [
      { ...page('a', null, '1', 'A'), position: 2 },
      { ...page('b', null, '1', 'B'), position: 1 }
    ];
    const retry = fakeConnector(reordered, body);
    await run(source.id, 'sync', retry.connector, flakyMedia);
    expect(retry.fetched).toEqual(['a']);
    expect((await getKbPageBlocks(pageA.id)).map((block) => block.type)).toEqual(['note', 'image']);

    const pages = await pagesBySource(source.id);
    expect(pages.find((row) => row.externalId === 'a')!.sortOrder).toBe(2);
  });

  it("lands synced pages in the chosen space, creating one per provider when asked, and rejects other orgs' spaces", async () => {
    const { source, organizationId, userId } = await setup();
    const [otherOrg] = await db
      .insert(schema.organization)
      .values({ name: `other-${randomUUID()}` })
      .returning();
    organizationIds.push(otherOrg!.id);
    const [foreignSpace] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: otherOrg!.id, name: 'Not yours', slug: 'not-yours' })
      .returning();

    const foreignTarget = [{ externalId: 'space-1', isSynced: true, targetSpaceId: foreignSpace!.id }];
    await expect(
      updateKbSourceService(organizationId, userId, source.id, { containers: foreignTarget })
    ).rejects.toMatchObject({ statusCode: 404 });

    const newTarget = [{ externalId: 'space-1', isSynced: true, targetSpaceId: null }];
    const updated = await updateKbSourceService(organizationId, userId, source.id, { containers: newTarget });
    const spaceId = updated.containers[0]!.targetSpaceId;
    const [space] = await db.select().from(schema.kbSpace).where(eq(schema.kbSpace.id, spaceId!));
    expect(space).toMatchObject({ organizationId, name: 'Confluence', visibility: 'team' });

    await run(source.id, 'import', fakeConnector([page('a', null, '1', 'A')], { a: [html('<p>A</p>')] }).connector);
    const [pageA] = await db
      .select({ spaceId: schema.kbPage.spaceId, status: schema.kbPage.status })
      .from(schema.kbPageSource)
      .innerJoin(schema.kbPage, eq(schema.kbPage.id, schema.kbPageSource.kbPageId))
      .where(eq(schema.kbPageSource.sourceId, source.id));
    expect(pageA).toEqual({ spaceId, status: 'published' });
  });
});
