import * as schema from '@db/schema';

import type { TNewSitePage, TSitePage } from '@db/types';
import type { TSitePageKind } from '@cio/utils/constants/site';
import type { TSitePageDocument } from '@cio/utils/validation/site';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

export type TSitePageSummary = Omit<TSitePage, 'draftDocument' | 'publishedDocument'> & {
  hasUnpublishedChanges: boolean;
};

export type TSitePageSettingsPatch = Partial<Pick<TNewSitePage, 'title' | 'slug' | 'seo' | 'showInNav' | 'access'>>;

export type TCreateSitePageInput = Omit<TNewSitePage, 'id' | 'createdAt' | 'updatedAt' | 'draftVersion' | 'status'>;

/**
 * Pages of a site without their documents, with a flag for drafts that differ from what is published.
 */
export async function listSitePages(siteId: string, dbClient: DbOrTxClient = db): Promise<TSitePageSummary[]> {
  return dbClient
    .select({
      id: schema.sitePage.id,
      siteId: schema.sitePage.siteId,
      kind: schema.sitePage.kind,
      slug: schema.sitePage.slug,
      title: schema.sitePage.title,
      seo: schema.sitePage.seo,
      showInNav: schema.sitePage.showInNav,
      access: schema.sitePage.access,
      status: schema.sitePage.status,
      draftVersion: schema.sitePage.draftVersion,
      position: schema.sitePage.position,
      updatedByProfileId: schema.sitePage.updatedByProfileId,
      createdAt: schema.sitePage.createdAt,
      updatedAt: schema.sitePage.updatedAt,
      hasUnpublishedChanges: sql<boolean>`${schema.sitePage.draftDocument} IS DISTINCT FROM ${schema.sitePage.publishedDocument}`
    })
    .from(schema.sitePage)
    .where(eq(schema.sitePage.siteId, siteId))
    .orderBy(asc(schema.sitePage.position), asc(schema.sitePage.createdAt));
}

export async function getSitePage(
  siteId: string,
  pageId: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePage | null> {
  const [page] = await dbClient
    .select()
    .from(schema.sitePage)
    .where(and(eq(schema.sitePage.id, pageId), eq(schema.sitePage.siteId, siteId)))
    .limit(1);

  return page ?? null;
}

export async function getSitePageBySlug(
  siteId: string,
  slug: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePage | null> {
  const [page] = await dbClient
    .select()
    .from(schema.sitePage)
    .where(and(eq(schema.sitePage.siteId, siteId), eq(schema.sitePage.slug, slug)))
    .limit(1);

  return page ?? null;
}

/**
 * Inserts a page. A missing `position` appends it after the site's last page.
 * Throws on a duplicate slug within the site.
 */
export async function createSitePage(input: TCreateSitePageInput, dbClient: DbOrTxClient = db): Promise<TSitePage> {
  const position =
    input.position ??
    sql`(select coalesce(max(${schema.sitePage.position}) + 1, 0) from ${schema.sitePage} where ${schema.sitePage.siteId} = ${input.siteId})`;

  const [page] = await dbClient
    .insert(schema.sitePage)
    .values({ ...input, position })
    .returning();

  return page;
}

/**
 * Saves a draft only when the stored version still equals `expectedVersion`, then bumps it.
 * @returns null when the page is missing or someone else saved first.
 */
export async function updateSitePageDraft(
  input: {
    siteId: string;
    pageId: string;
    document: TSitePageDocument;
    expectedVersion: number;
    updatedByProfileId: string | null;
  },
  dbClient: DbOrTxClient = db
): Promise<Pick<TSitePage, 'id' | 'draftVersion' | 'updatedAt'> | null> {
  const [page] = await dbClient
    .update(schema.sitePage)
    .set({
      draftDocument: input.document,
      draftVersion: sql`${schema.sitePage.draftVersion} + 1`,
      updatedByProfileId: input.updatedByProfileId,
      updatedAt: new Date().toISOString()
    })
    .where(
      and(
        eq(schema.sitePage.id, input.pageId),
        eq(schema.sitePage.siteId, input.siteId),
        eq(schema.sitePage.draftVersion, input.expectedVersion)
      )
    )
    .returning({
      id: schema.sitePage.id,
      draftVersion: schema.sitePage.draftVersion,
      updatedAt: schema.sitePage.updatedAt
    });

  return page ?? null;
}

/**
 * Updates the page settings in `patch`. Throws on a duplicate slug within the site.
 */
export async function updateSitePageSettings(
  siteId: string,
  pageId: string,
  patch: TSitePageSettingsPatch,
  updatedByProfileId: string | null,
  dbClient: DbOrTxClient = db
): Promise<TSitePage | null> {
  const [page] = await dbClient
    .update(schema.sitePage)
    .set({ ...patch, updatedByProfileId, updatedAt: new Date().toISOString() })
    .where(and(eq(schema.sitePage.id, pageId), eq(schema.sitePage.siteId, siteId)))
    .returning();

  return page ?? null;
}

export async function deleteSitePage(
  siteId: string,
  pageId: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePage | null> {
  const [page] = await dbClient
    .delete(schema.sitePage)
    .where(and(eq(schema.sitePage.id, pageId), eq(schema.sitePage.siteId, siteId)))
    .returning();

  return page ?? null;
}

export async function listSitePagesWithDocuments(siteId: string, dbClient: DbOrTxClient = db): Promise<TSitePage[]> {
  return dbClient
    .select()
    .from(schema.sitePage)
    .where(eq(schema.sitePage.siteId, siteId))
    .orderBy(asc(schema.sitePage.position), asc(schema.sitePage.createdAt));
}

export async function countSitePagesByKind(
  siteId: string,
  kind: TSitePageKind,
  dbClient: DbOrTxClient = db
): Promise<number> {
  const [row] = await dbClient
    .select({ total: count() })
    .from(schema.sitePage)
    .where(and(eq(schema.sitePage.siteId, siteId), eq(schema.sitePage.kind, kind)));

  return row?.total ?? 0;
}

export type TSitePageWithOrganization = Pick<
  TSitePage,
  'id' | 'siteId' | 'kind' | 'slug' | 'access' | 'status' | 'publishedDocument'
> & { organizationId: string };

/**
 * A page by id across all orgs together with the org that owns its site, for anonymous endpoints that only know the page id.
 */
export async function getSitePageWithOrganization(
  pageId: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePageWithOrganization | null> {
  const [row] = await dbClient
    .select({
      id: schema.sitePage.id,
      siteId: schema.sitePage.siteId,
      kind: schema.sitePage.kind,
      slug: schema.sitePage.slug,
      access: schema.sitePage.access,
      status: schema.sitePage.status,
      publishedDocument: schema.sitePage.publishedDocument,
      organizationId: schema.site.organizationId
    })
    .from(schema.sitePage)
    .innerJoin(schema.site, eq(schema.sitePage.siteId, schema.site.id))
    .where(eq(schema.sitePage.id, pageId))
    .limit(1);

  return row ?? null;
}
