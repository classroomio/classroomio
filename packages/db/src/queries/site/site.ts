import * as schema from '@db/schema';

import type { TSite } from '@db/types';
import type { TSiteChrome, TSiteSnapshot, TSiteTheme } from '@cio/utils/validation/site';
import { eq, and, isNotNull } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

export type TPublishedSiteSnapshot = {
  siteId: string;
  publishedAt: string;
  snapshot: TSiteSnapshot;
};

export async function getSiteByOrgId(organizationId: string, dbClient: DbOrTxClient = db): Promise<TSite | null> {
  const [site] = await dbClient
    .select()
    .from(schema.site)
    .where(eq(schema.site.organizationId, organizationId))
    .limit(1);

  return site ?? null;
}

/**
 * Inserts the org's site unless one exists; concurrent callers end up with the same row.
 */
export async function createSiteIfMissing(
  input: { organizationId: string; theme: TSiteTheme; draftChrome: TSiteChrome },
  dbClient: DbOrTxClient = db
): Promise<TSite> {
  const [created] = await dbClient
    .insert(schema.site)
    .values(input)
    .onConflictDoNothing({ target: schema.site.organizationId })
    .returning();

  if (created) return created;

  const [existing] = await dbClient
    .select()
    .from(schema.site)
    .where(eq(schema.site.organizationId, input.organizationId))
    .limit(1);

  return existing;
}

export async function updateSiteTheme(
  siteId: string,
  theme: TSiteTheme,
  dbClient: DbOrTxClient = db
): Promise<TSite | null> {
  const [site] = await dbClient
    .update(schema.site)
    .set({ theme, updatedAt: new Date().toISOString() })
    .where(eq(schema.site.id, siteId))
    .returning();

  return site ?? null;
}

export async function updateSiteChrome(
  siteId: string,
  draftChrome: TSiteChrome,
  dbClient: DbOrTxClient = db
): Promise<TSite | null> {
  const [site] = await dbClient
    .update(schema.site)
    .set({ draftChrome, updatedAt: new Date().toISOString() })
    .where(eq(schema.site.id, siteId))
    .returning();

  return site ?? null;
}

/**
 * The org's current published snapshot, read in one query. Null until the org first publishes.
 */
export async function getPublishedSiteSnapshotByOrgId(
  organizationId: string,
  dbClient: DbOrTxClient = db
): Promise<TPublishedSiteSnapshot | null> {
  const [row] = await dbClient
    .select({
      siteId: schema.site.id,
      publishedAt: schema.site.publishedAt,
      snapshot: schema.site.publishedSnapshot
    })
    .from(schema.site)
    .where(and(eq(schema.site.organizationId, organizationId), isNotNull(schema.site.publishedSnapshot)))
    .limit(1);

  if (!row?.snapshot || !row.publishedAt) return null;

  return { siteId: row.siteId, publishedAt: row.publishedAt, snapshot: row.snapshot };
}
