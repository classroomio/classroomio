import { createHash } from 'node:crypto';

import * as schema from '@db/schema';

import type { TSite, TSiteRevision } from '@db/types';
import { SITE_SNAPSHOT_VERSION } from '@cio/utils/constants/site';
import type { TSitePicks, TSiteRevisionPage, TSiteSnapshot, TSiteSnapshotPage } from '@cio/utils/validation/site';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

export type TPublishSiteInput = {
  siteId: string;
  pageIds?: string[];
  label?: string;
  publishedByProfileId: string | null;
  checked: { siteUpdatedAt: string; pageUpdatedAt: Record<string, string> };
};

export type TPublishSiteResult = {
  site: TSite;
  revision: TSiteRevision;
  publishedPageIds: string[];
};

export type TPublishSiteOutcome = { status: 'published'; result: TPublishSiteResult } | { status: 'conflict' };

function hashSnapshotPage(page: TSiteSnapshotPage): string {
  const picks = Object.entries(page.picks).sort(([firstBlockId], [secondBlockId]) =>
    firstBlockId.localeCompare(secondBlockId)
  );
  const content = JSON.stringify([
    page.kind,
    page.slug,
    page.title,
    page.seo,
    page.showInNav,
    page.access,
    page.document,
    picks
  ]);

  return createHash('sha256').update(content).digest('hex');
}

/**
 * The hand-picked course ids of each block, in pick order, for the given pages as they stand in the draft.
 */
async function readDraftPicks(tx: DbOrTxClient, pageIds: string[]): Promise<Map<string, TSitePicks>> {
  const picksByPage = new Map<string, TSitePicks>();

  if (pageIds.length === 0) return picksByPage;

  const items = await tx
    .select()
    .from(schema.siteBlockItem)
    .where(inArray(schema.siteBlockItem.pageId, pageIds))
    .orderBy(asc(schema.siteBlockItem.blockId), asc(schema.siteBlockItem.position));

  for (const item of items) {
    const picks = picksByPage.get(item.pageId) ?? {};

    picks[item.blockId] = [...(picks[item.blockId] ?? []), (item.courseId ?? item.postId) as string];
    picksByPage.set(item.pageId, picks);
  }

  return picksByPage;
}

async function runPublishSite(input: TPublishSiteInput, tx: DbOrTxClient): Promise<TPublishSiteOutcome | null> {
  const [site] = await tx.select().from(schema.site).where(eq(schema.site.id, input.siteId)).for('update').limit(1);

  if (!site) return null;

  const pages = await tx
    .select()
    .from(schema.sitePage)
    .where(eq(schema.sitePage.siteId, input.siteId))
    .orderBy(asc(schema.sitePage.position), asc(schema.sitePage.createdAt))
    .for('update');

  const requestedPageIds = input.pageIds ? new Set(input.pageIds) : null;
  const publishingPages = pages.filter((page) => !requestedPageIds || requestedPageIds.has(page.id));
  const isUnchangedSinceChecks =
    site.updatedAt === input.checked.siteUpdatedAt &&
    publishingPages.every((page) => input.checked.pageUpdatedAt[page.id] === page.updatedAt);

  if (!isUnchangedSinceChecks) return { status: 'conflict' };

  const publishedPageIds = publishingPages.map((page) => page.id);

  if (publishedPageIds.length > 0) {
    await tx
      .update(schema.sitePage)
      .set({
        publishedDocument: sql`${schema.sitePage.draftDocument}`,
        status: 'PUBLISHED',
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.sitePage.siteId, input.siteId), inArray(schema.sitePage.id, publishedPageIds)));
  }

  const publishedIdSet = new Set(publishedPageIds);
  const draftPicks = await readDraftPicks(tx, publishedPageIds);
  const previousSnapshotPages = new Map((site.publishedSnapshot?.pages ?? []).map((page) => [page.id, page]));
  const snapshotPages: TSiteSnapshotPage[] = [];

  for (const page of pages) {
    const document = publishedIdSet.has(page.id) ? page.draftDocument : page.publishedDocument;

    if (!document) continue;

    const picks = publishedIdSet.has(page.id)
      ? (draftPicks.get(page.id) ?? {})
      : (previousSnapshotPages.get(page.id)?.picks ?? {});

    snapshotPages.push({
      id: page.id,
      kind: page.kind,
      slug: page.slug,
      title: page.title,
      seo: page.seo,
      showInNav: page.showInNav,
      access: page.access,
      document,
      picks
    });
  }

  const redirects = await tx
    .select({
      fromPath: schema.siteRedirect.fromPath,
      toPath: schema.siteRedirect.toPath,
      permanent: schema.siteRedirect.permanent
    })
    .from(schema.siteRedirect)
    .where(eq(schema.siteRedirect.siteId, input.siteId))
    .orderBy(asc(schema.siteRedirect.fromPath));

  const [previousRevision] = await tx
    .select({ snapshot: schema.siteRevision.snapshot })
    .from(schema.siteRevision)
    .where(eq(schema.siteRevision.siteId, input.siteId))
    .orderBy(desc(schema.siteRevision.createdAt))
    .limit(1);

  const previousHashes = new Map((previousRevision?.snapshot.pages ?? []).map((page) => [page.id, page.contentHash]));
  const publishedAt = new Date().toISOString();

  const revisionPages: TSiteRevisionPage[] = snapshotPages.map(({ document, picks, ...meta }) => {
    const contentHash = hashSnapshotPage({ ...meta, document, picks });
    const changed = previousHashes.get(meta.id) !== contentHash;

    return changed ? { ...meta, contentHash, document, picks } : { ...meta, contentHash };
  });

  const snapshot: TSiteSnapshot = {
    version: SITE_SNAPSHOT_VERSION,
    publishedAt,
    theme: site.theme,
    chrome: site.draftChrome,
    pages: snapshotPages,
    redirects
  };

  const [updatedSite] = await tx
    .update(schema.site)
    .set({ publishedSnapshot: snapshot, publishedAt, updatedAt: publishedAt })
    .where(eq(schema.site.id, input.siteId))
    .returning();

  const [revision] = await tx
    .insert(schema.siteRevision)
    .values({
      siteId: input.siteId,
      label: input.label ?? null,
      snapshot: {
        version: SITE_SNAPSHOT_VERSION,
        publishedAt,
        theme: site.theme,
        chrome: site.draftChrome,
        pages: revisionPages,
        redirects
      },
      publishedByProfileId: input.publishedByProfileId
    })
    .returning();

  return { status: 'published', result: { site: updatedSite, revision, publishedPageIds } };
}

/**
 * Publishes the listed pages (all when `pageIds` is omitted): copies drafts to published, rebuilds the
 * site's published snapshot from every published page, and records a revision that stores a page's
 * document and hand-picked course ids only when its content changed since the previous revision.
 * A page's picks are frozen into the snapshot, so later edits to the draft picks stay invisible until the next publish.
 * Serialised per site. Publishes only the state the pre-publish checks saw: the site row and every page being
 * published are locked, and if the site's or a page's `updatedAt` differs from `input.checked`, nothing is written.
 * @returns null when the site does not exist, `conflict` when a page's draft or settings, the chrome or the theme
 * changed since the checks.
 */
export async function publishSite(
  input: TPublishSiteInput,
  dbClient?: DbOrTxClient
): Promise<TPublishSiteOutcome | null> {
  if (dbClient) return runPublishSite(input, dbClient);

  return db.transaction((tx) => runPublishSite(input, tx));
}
