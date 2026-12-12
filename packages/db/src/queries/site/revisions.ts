import * as schema from '@db/schema';

import type { TSiteRevision } from '@db/types';
import type { TSitePageDocument, TSitePicks } from '@cio/utils/validation/site';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

export type TSiteRevisionSummary = Omit<TSiteRevision, 'snapshot'> & {
  pageCount: number;
  changedPageIds: string[];
};

export async function listSiteRevisions(
  siteId: string,
  options: { limit?: number; offset?: number; since?: string } = {},
  dbClient: DbOrTxClient = db
): Promise<TSiteRevisionSummary[]> {
  const conditions = [eq(schema.siteRevision.siteId, siteId)];

  if (options.since) conditions.push(gte(schema.siteRevision.createdAt, options.since));

  return dbClient
    .select({
      id: schema.siteRevision.id,
      siteId: schema.siteRevision.siteId,
      label: schema.siteRevision.label,
      publishedByProfileId: schema.siteRevision.publishedByProfileId,
      createdAt: schema.siteRevision.createdAt,
      pageCount: sql<number>`jsonb_array_length(${schema.siteRevision.snapshot} -> 'pages')`.mapWith(Number),
      changedPageIds: sql<
        string[]
      >`coalesce((select jsonb_agg(page ->> 'id') from jsonb_array_elements(${schema.siteRevision.snapshot} -> 'pages') as page where page ? 'document'), '[]'::jsonb)`
    })
    .from(schema.siteRevision)
    .where(and(...conditions))
    .orderBy(desc(schema.siteRevision.createdAt))
    .limit(options.limit ?? 50)
    .offset(options.offset ?? 0);
}

export async function getSiteRevision(
  siteId: string,
  revisionId: string,
  dbClient: DbOrTxClient = db
): Promise<TSiteRevision | null> {
  const [revision] = await dbClient
    .select()
    .from(schema.siteRevision)
    .where(and(eq(schema.siteRevision.id, revisionId), eq(schema.siteRevision.siteId, siteId)))
    .limit(1);

  return revision ?? null;
}

export type TSiteRevisionPageContent = { document: TSitePageDocument; picks: TSitePicks };

/**
 * The document and hand-picked course ids a revision holds for a page. A revision stores them only when the page
 * changed, so an unchanged page is resolved from the newest earlier revision whose entry has the same content hash.
 * @returns null when the revision or page entry is missing, or no earlier revision holds the content.
 */
export async function getSiteRevisionPageContent(
  siteId: string,
  revisionId: string,
  pageId: string,
  dbClient: DbOrTxClient = db
): Promise<TSiteRevisionPageContent | null> {
  const revision = await getSiteRevision(siteId, revisionId, dbClient);
  const entry = revision?.snapshot.pages.find((page) => page.id === pageId);

  if (!revision || !entry) return null;
  if (entry.document) return { document: entry.document, picks: entry.picks ?? {} };

  const earlierRevisions = await dbClient
    .select({ id: schema.siteRevision.id })
    .from(schema.siteRevision)
    .where(and(eq(schema.siteRevision.siteId, siteId), lt(schema.siteRevision.createdAt, revision.createdAt)))
    .orderBy(desc(schema.siteRevision.createdAt));

  for (const earlier of earlierRevisions) {
    const earlierRevision = await getSiteRevision(siteId, earlier.id, dbClient);
    const earlierEntry = earlierRevision?.snapshot.pages.find(
      (page) => page.id === pageId && page.contentHash === entry.contentHash
    );

    if (earlierEntry?.document) return { document: earlierEntry.document, picks: earlierEntry.picks ?? {} };
  }

  return null;
}
