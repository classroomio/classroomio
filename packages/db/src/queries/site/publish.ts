import { createHash } from 'node:crypto';

import * as schema from '@db/schema';

import type { TSite, TSiteRevision } from '@db/types';
import { SITE_SNAPSHOT_VERSION } from '@cio/utils/constants/site';
import type { TSiteRevisionPage, TSiteSnapshot, TSiteSnapshotPage } from '@cio/utils/validation/site';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

export type TPublishSiteInput = {
  siteId: string;
  pageIds?: string[];
  label?: string;
  publishedByProfileId: string | null;
};

export type TPublishSiteResult = {
  site: TSite;
  revision: TSiteRevision;
  publishedPageIds: string[];
};

function hashSnapshotPage(page: TSiteSnapshotPage): string {
  const content = JSON.stringify([
    page.kind,
    page.slug,
    page.title,
    page.seo,
    page.showInNav,
    page.access,
    page.document
  ]);

  return createHash('sha256').update(content).digest('hex');
}

async function runPublishSite(input: TPublishSiteInput, tx: DbOrTxClient): Promise<TPublishSiteResult | null> {
  const [site] = await tx.select().from(schema.site).where(eq(schema.site.id, input.siteId)).for('update').limit(1);

  if (!site) return null;

  const pages = await tx
    .select()
    .from(schema.sitePage)
    .where(eq(schema.sitePage.siteId, input.siteId))
    .orderBy(asc(schema.sitePage.position), asc(schema.sitePage.createdAt));

  const requestedPageIds = input.pageIds ? new Set(input.pageIds) : null;
  const publishedPageIds = pages
    .filter((page) => !requestedPageIds || requestedPageIds.has(page.id))
    .map((page) => page.id);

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
  const snapshotPages: TSiteSnapshotPage[] = [];

  for (const page of pages) {
    const document = publishedIdSet.has(page.id) ? page.draftDocument : page.publishedDocument;

    if (!document) continue;

    snapshotPages.push({
      id: page.id,
      kind: page.kind,
      slug: page.slug,
      title: page.title,
      seo: page.seo,
      showInNav: page.showInNav,
      access: page.access,
      document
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

  const revisionPages: TSiteRevisionPage[] = snapshotPages.map(({ document, ...meta }) => {
    const contentHash = hashSnapshotPage({ ...meta, document });
    const changed = previousHashes.get(meta.id) !== contentHash;

    return changed ? { ...meta, contentHash, document } : { ...meta, contentHash };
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

  return { site: updatedSite, revision, publishedPageIds };
}

/**
 * Publishes the listed pages (all when `pageIds` is omitted): copies drafts to published, rebuilds the
 * site's published snapshot from every published page, and records a revision that stores a page's
 * document only when its content changed since the previous revision. Serialised per site.
 * @returns null when the site does not exist.
 */
export async function publishSite(
  input: TPublishSiteInput,
  dbClient?: DbOrTxClient
): Promise<TPublishSiteResult | null> {
  if (dbClient) return runPublishSite(input, dbClient);

  return db.transaction((tx) => runPublishSite(input, tx));
}
