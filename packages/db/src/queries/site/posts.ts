import * as schema from '@db/schema';

import type { TNewSitePost, TSitePost } from '@db/types';
import { ROLE } from '@cio/utils/constants';
import type { TSitePostStatus } from '@cio/utils/constants/site';
import { and, asc, desc, eq, exists, ilike, inArray, isNotNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { db, type DbOrTxClient, type TxClient } from '@db/drizzle';

export type TSitePostTagRef = { id: string; name: string; slug: string };

export type TSitePostSummary = Omit<TSitePost, 'body'> & {
  authorName: string | null;
  wordCount: number;
  tags: TSitePostTagRef[];
};

export type TSitePostDetail = TSitePost & { authorName: string | null; tags: TSitePostTagRef[] };

export type TSitePublicPostRow = Omit<TSitePost, 'body' | 'status' | 'authorProfileId'> & {
  authorName: string | null;
  wordCount: number;
  tags: TSitePostTagRef[];
};

export type TSitePublicPostDetailRow = TSitePublicPostRow & { body: string };

export type TListSitePostsFilter = {
  status?: TSitePostStatus;
  search?: string;
  tagSlug?: string;
  limit: number;
  offset: number;
};

export type TPublicSitePostsFilter = {
  source: 'latest' | 'tag';
  tagSlug?: string;
  sort: 'newest' | 'title';
  limit: number;
  excludePostId?: string;
};

export type TSitePickedPostState = {
  pageId: string;
  blockId: string;
  postId: string;
  title: string | null;
  isPublic: boolean;
};

export type TCreateSitePostInput = Omit<TNewSitePost, 'id' | 'createdAt' | 'updatedAt'>;
export type TUpdateSitePostInput = Partial<
  Pick<TNewSitePost, 'slug' | 'title' | 'excerpt' | 'coverImage' | 'body' | 'seo' | 'authorProfileId'>
>;

const wordCountSql =
  sql<number>`coalesce(array_length(regexp_split_to_array(nullif(trim(regexp_replace(${schema.sitePost.body}, '<[^>]*>', ' ', 'g')), ''), '\\s+'), 1), 0)`.mapWith(
    Number
  );

const authorNameSql = sql<
  string | null
>`(select ${schema.profile.fullname} from ${schema.profile} where ${schema.profile.id} = ${schema.sitePost.authorProfileId})`;

const summaryColumns = {
  id: schema.sitePost.id,
  siteId: schema.sitePost.siteId,
  slug: schema.sitePost.slug,
  title: schema.sitePost.title,
  excerpt: schema.sitePost.excerpt,
  coverImage: schema.sitePost.coverImage,
  seo: schema.sitePost.seo,
  status: schema.sitePost.status,
  publishAt: schema.sitePost.publishAt,
  authorProfileId: schema.sitePost.authorProfileId,
  createdAt: schema.sitePost.createdAt,
  updatedAt: schema.sitePost.updatedAt,
  authorName: authorNameSql,
  wordCount: wordCountSql
};

const publicColumns = {
  id: schema.sitePost.id,
  siteId: schema.sitePost.siteId,
  slug: schema.sitePost.slug,
  title: schema.sitePost.title,
  excerpt: schema.sitePost.excerpt,
  coverImage: schema.sitePost.coverImage,
  seo: schema.sitePost.seo,
  publishAt: schema.sitePost.publishAt,
  createdAt: schema.sitePost.createdAt,
  updatedAt: schema.sitePost.updatedAt,
  authorName: authorNameSql,
  wordCount: wordCountSql
};

function publishedCondition(siteId: string): SQL {
  return and(
    eq(schema.sitePost.siteId, siteId),
    isNotNull(schema.sitePost.publishAt),
    or(
      eq(schema.sitePost.status, 'published'),
      and(eq(schema.sitePost.status, 'scheduled'), lte(schema.sitePost.publishAt, sql`now()`))
    )
  ) as SQL;
}

function taggedWith(tagSlug: string): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(schema.sitePostTag)
      .innerJoin(schema.tag, eq(schema.sitePostTag.tagId, schema.tag.id))
      .where(and(eq(schema.sitePostTag.postId, schema.sitePost.id), eq(schema.tag.slug, tagSlug)))
  );
}

async function attachTags<TRow extends { id: string }>(
  rows: TRow[],
  dbClient: DbOrTxClient
): Promise<Array<TRow & { tags: TSitePostTagRef[] }>> {
  if (rows.length === 0) return [];

  const tagRows = await dbClient
    .select({ postId: schema.sitePostTag.postId, id: schema.tag.id, name: schema.tag.name, slug: schema.tag.slug })
    .from(schema.sitePostTag)
    .innerJoin(schema.tag, eq(schema.sitePostTag.tagId, schema.tag.id))
    .where(
      inArray(
        schema.sitePostTag.postId,
        rows.map((row) => row.id)
      )
    )
    .orderBy(asc(schema.tag.name));

  return rows.map((row) => ({
    ...row,
    tags: tagRows.filter((tagRow) => tagRow.postId === row.id).map(({ id, name, slug }) => ({ id, name, slug }))
  }));
}

/**
 * Posts of a site for the admin list, newest first, without their bodies. `total` counts every match, not just the page.
 */
export async function listSitePosts(
  siteId: string,
  filter: TListSitePostsFilter,
  dbClient: DbOrTxClient = db
): Promise<{ items: TSitePostSummary[]; total: number }> {
  const conditions: SQL[] = [eq(schema.sitePost.siteId, siteId)];

  if (filter.status) conditions.push(eq(schema.sitePost.status, filter.status));

  if (filter.tagSlug) conditions.push(taggedWith(filter.tagSlug));

  if (filter.search) {
    const pattern = `%${filter.search.replace(/[\\%_]/g, '\\$&')}%`;

    conditions.push(or(ilike(schema.sitePost.title, pattern), ilike(schema.sitePost.slug, pattern)) as SQL);
  }

  const where = and(...conditions);
  const [rows, [totalRow]] = await Promise.all([
    dbClient
      .select(summaryColumns)
      .from(schema.sitePost)
      .where(where)
      .orderBy(desc(sql`coalesce(${schema.sitePost.publishAt}, ${schema.sitePost.updatedAt})`), asc(schema.sitePost.id))
      .limit(filter.limit)
      .offset(filter.offset),
    dbClient
      .select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(schema.sitePost)
      .where(where)
  ]);

  return { items: await attachTags(rows, dbClient), total: totalRow?.total ?? 0 };
}

export async function countSitePostsByStatus(
  siteId: string,
  dbClient: DbOrTxClient = db
): Promise<Record<TSitePostStatus, number>> {
  const rows = await dbClient
    .select({ status: schema.sitePost.status, total: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.sitePost)
    .where(eq(schema.sitePost.siteId, siteId))
    .groupBy(schema.sitePost.status);
  const counts: Record<TSitePostStatus, number> = { draft: 0, published: 0, scheduled: 0 };

  for (const row of rows) counts[row.status] = row.total;

  return counts;
}

export async function getSitePost(
  siteId: string,
  postId: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePostDetail | null> {
  const [row] = await dbClient
    .select({ ...summaryColumns, body: schema.sitePost.body })
    .from(schema.sitePost)
    .where(and(eq(schema.sitePost.id, postId), eq(schema.sitePost.siteId, siteId)))
    .limit(1);

  if (!row) return null;

  const [withTags] = await attachTags([row], dbClient);
  const { wordCount: _wordCount, ...detail } = withTags;

  return detail;
}

export async function getSitePostBySlug(
  siteId: string,
  slug: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePost | null> {
  const [post] = await dbClient
    .select()
    .from(schema.sitePost)
    .where(and(eq(schema.sitePost.siteId, siteId), eq(schema.sitePost.slug, slug)))
    .limit(1);

  return post ?? null;
}

/**
 * Slugs of the site's posts that equal `baseSlug` or start with `baseSlug-`, for picking a free suffix.
 */
export async function listSitePostSlugsLike(
  siteId: string,
  baseSlug: string,
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  const escapedBase = baseSlug.replace(/[\\%_]/g, '\\$&');
  const rows = await dbClient
    .select({ slug: schema.sitePost.slug })
    .from(schema.sitePost)
    .where(
      and(
        eq(schema.sitePost.siteId, siteId),
        or(eq(schema.sitePost.slug, baseSlug), ilike(schema.sitePost.slug, `${escapedBase}-%`))
      )
    );

  return rows.map((row) => row.slug);
}

export async function listSitePostSlugs(siteId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  const rows = await dbClient
    .select({ slug: schema.sitePost.slug })
    .from(schema.sitePost)
    .where(eq(schema.sitePost.siteId, siteId));

  return rows.map((row) => row.slug);
}

/**
 * The ids among `tagIds` that are tags of the org.
 */
export async function listOrgTagIdsAmong(
  orgId: string,
  tagIds: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (tagIds.length === 0) return [];

  const rows = await dbClient
    .select({ id: schema.tag.id })
    .from(schema.tag)
    .where(and(eq(schema.tag.organizationId, orgId), inArray(schema.tag.id, tagIds)));

  return rows.map((row) => row.id);
}

/**
 * The profile ids among `profileIds` that are active admins or tutors of the org, who may be named as a post's author.
 */
export async function listOrgAuthorProfileIdsAmong(
  orgId: string,
  profileIds: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (profileIds.length === 0) return [];

  const rows = await dbClient
    .select({ profileId: schema.organizationmember.profileId })
    .from(schema.organizationmember)
    .where(
      and(
        eq(schema.organizationmember.organizationId, orgId),
        eq(schema.organizationmember.status, 'ACTIVE'),
        inArray(schema.organizationmember.roleId, [ROLE.ADMIN, ROLE.TUTOR]),
        inArray(schema.organizationmember.profileId, profileIds)
      )
    );

  return rows.flatMap((row) => (row.profileId ? [row.profileId] : []));
}

async function runReplaceSitePostTags(postId: string, tagIds: string[], tx: DbOrTxClient) {
  await tx.delete(schema.sitePostTag).where(eq(schema.sitePostTag.postId, postId));

  if (tagIds.length === 0) return;

  await tx.insert(schema.sitePostTag).values(tagIds.map((tagId) => ({ postId, tagId })));
}

export async function replaceSitePostTags(postId: string, tagIds: string[], dbClient?: DbOrTxClient): Promise<void> {
  if (dbClient) return runReplaceSitePostTags(postId, tagIds, dbClient);

  return db.transaction((tx: TxClient) => runReplaceSitePostTags(postId, tagIds, tx));
}

/**
 * Inserts a post. Throws on a duplicate slug within the site.
 */
export async function createSitePost(input: TCreateSitePostInput, dbClient: DbOrTxClient = db): Promise<TSitePost> {
  const [post] = await dbClient.insert(schema.sitePost).values(input).returning();

  return post;
}

export async function updateSitePost(
  siteId: string,
  postId: string,
  patch: TUpdateSitePostInput,
  dbClient: DbOrTxClient = db
): Promise<TSitePost | null> {
  const [post] = await dbClient
    .update(schema.sitePost)
    .set({ ...patch, updatedAt: new Date().toISOString() })
    .where(and(eq(schema.sitePost.id, postId), eq(schema.sitePost.siteId, siteId)))
    .returning();

  return post ?? null;
}

export async function setSitePostStatus(
  siteId: string,
  postId: string,
  state: { status: TSitePostStatus; publishAt: string | null },
  dbClient: DbOrTxClient = db
): Promise<TSitePost | null> {
  const [post] = await dbClient
    .update(schema.sitePost)
    .set({ status: state.status, publishAt: state.publishAt, updatedAt: new Date().toISOString() })
    .where(and(eq(schema.sitePost.id, postId), eq(schema.sitePost.siteId, siteId)))
    .returning();

  return post ?? null;
}

export async function deleteSitePost(siteId: string, postId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  const rows = await dbClient
    .delete(schema.sitePost)
    .where(and(eq(schema.sitePost.id, postId), eq(schema.sitePost.siteId, siteId)))
    .returning({ id: schema.sitePost.id });

  return rows.length > 0;
}

/**
 * Turns scheduled posts whose time has come into published ones. Returns the posts it changed.
 */
export async function publishDueSitePosts(
  now: string,
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string; siteId: string }>> {
  return dbClient
    .update(schema.sitePost)
    .set({ status: 'published', updatedAt: now })
    .where(and(eq(schema.sitePost.status, 'scheduled'), lte(schema.sitePost.publishAt, now)))
    .returning({ id: schema.sitePost.id, siteId: schema.sitePost.siteId });
}

function publicOrder(sort: TPublicSitePostsFilter['sort']): SQL[] {
  if (sort === 'title') return [asc(schema.sitePost.title)];

  return [desc(schema.sitePost.publishAt), asc(schema.sitePost.id)];
}

/**
 * Published posts a latest or by-tag Posts block shows. Scheduled posts show once their time has passed.
 */
export async function listPublishedSitePosts(
  siteId: string,
  filter: TPublicSitePostsFilter,
  dbClient: DbOrTxClient = db
): Promise<TSitePublicPostRow[]> {
  const conditions = [publishedCondition(siteId)];

  if (filter.source === 'tag' && filter.tagSlug) conditions.push(taggedWith(filter.tagSlug));

  if (filter.excludePostId) conditions.push(ne(schema.sitePost.id, filter.excludePostId));

  const rows = await dbClient
    .select(publicColumns)
    .from(schema.sitePost)
    .where(and(...conditions))
    .orderBy(...publicOrder(filter.sort))
    .limit(filter.limit);

  return attachTags(rows, dbClient);
}

/**
 * The published posts among `postIds`, in no particular order. Drafts and posts of another site are dropped.
 */
export async function listPublishedSitePostsByIds(
  siteId: string,
  postIds: string[],
  dbClient: DbOrTxClient = db
): Promise<TSitePublicPostRow[]> {
  if (postIds.length === 0) return [];

  const rows = await dbClient
    .select(publicColumns)
    .from(schema.sitePost)
    .where(and(publishedCondition(siteId), inArray(schema.sitePost.id, postIds)));

  return attachTags(rows, dbClient);
}

/**
 * Hand-picked posts of every block on a page, in pick order, for the draft preview.
 */
export async function listPickedPublishedSitePosts(
  pageId: string,
  siteId: string,
  dbClient: DbOrTxClient = db
): Promise<Array<TSitePublicPostRow & { blockId: string }>> {
  const rows = await dbClient
    .select({ ...publicColumns, blockId: schema.siteBlockItem.blockId })
    .from(schema.siteBlockItem)
    .innerJoin(schema.sitePost, eq(schema.siteBlockItem.postId, schema.sitePost.id))
    .where(and(eq(schema.siteBlockItem.pageId, pageId), publishedCondition(siteId)))
    .orderBy(asc(schema.siteBlockItem.blockId), asc(schema.siteBlockItem.position));

  return attachTags(rows, dbClient);
}

export async function getPublishedSitePostBySlug(
  siteId: string,
  slug: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePublicPostDetailRow | null> {
  const [row] = await dbClient
    .select({ ...publicColumns, body: schema.sitePost.body })
    .from(schema.sitePost)
    .where(and(publishedCondition(siteId), eq(schema.sitePost.slug, slug)))
    .limit(1);

  if (!row) return null;

  const [withTags] = await attachTags([row], dbClient);

  return withTags;
}

/**
 * Published posts that share a tag with `postId` first, then the newest others, up to `limit`.
 */
export async function listRelatedPublishedSitePosts(
  siteId: string,
  postId: string,
  tagIds: string[],
  limit: number,
  dbClient: DbOrTxClient = db
): Promise<TSitePublicPostRow[]> {
  const sharesTagOrder =
    tagIds.length === 0
      ? []
      : [
          desc(
            sql<boolean>`exists (select 1 from ${schema.sitePostTag} where ${schema.sitePostTag.postId} = ${schema.sitePost.id} and ${inArray(schema.sitePostTag.tagId, tagIds)})`
          )
        ];

  const rows = await dbClient
    .select(publicColumns)
    .from(schema.sitePost)
    .where(and(publishedCondition(siteId), ne(schema.sitePost.id, postId)))
    .orderBy(...sharesTagOrder, desc(schema.sitePost.publishAt), asc(schema.sitePost.id))
    .limit(limit);

  return attachTags(rows, dbClient);
}

/**
 * Slug and last change of every published, indexable post, for the sitemap.
 */
export async function listPublishedSitePostSitemapRows(
  siteId: string,
  dbClient: DbOrTxClient = db
): Promise<Array<{ slug: string; updatedAt: string }>> {
  return dbClient
    .select({ slug: schema.sitePost.slug, updatedAt: schema.sitePost.updatedAt })
    .from(schema.sitePost)
    .where(and(publishedCondition(siteId), sql`coalesce(${schema.sitePost.seo} ->> 'noindex', 'false') <> 'true'`))
    .orderBy(desc(schema.sitePost.publishAt));
}

/**
 * Every hand-picked post of a site with whether it is still public, for pre-publish checks.
 */
export async function listSitePickedPostStates(
  siteId: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePickedPostState[]> {
  const rows = await dbClient
    .select({
      pageId: schema.siteBlockItem.pageId,
      blockId: schema.siteBlockItem.blockId,
      postId: schema.siteBlockItem.postId,
      title: schema.sitePost.title,
      isPublic: sql<boolean>`(${schema.sitePost.id} is not null and ${schema.sitePost.siteId} = ${siteId} and ${schema.sitePost.publishAt} is not null and (${schema.sitePost.status} = 'published' or (${schema.sitePost.status} = 'scheduled' and ${schema.sitePost.publishAt} <= now())))`
    })
    .from(schema.siteBlockItem)
    .innerJoin(schema.sitePage, eq(schema.siteBlockItem.pageId, schema.sitePage.id))
    .leftJoin(schema.sitePost, eq(schema.siteBlockItem.postId, schema.sitePost.id))
    .where(and(eq(schema.sitePage.siteId, siteId), isNotNull(schema.siteBlockItem.postId)));

  return rows.map((row) => ({ ...row, postId: row.postId as string, isPublic: Boolean(row.isPublic) }));
}

export async function listPublishedSitePostSlugs(siteId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  const rows = await dbClient
    .select({ slug: schema.sitePost.slug })
    .from(schema.sitePost)
    .where(publishedCondition(siteId));

  return rows.map((row) => row.slug);
}

export async function countPublishedSitePosts(siteId: string, dbClient: DbOrTxClient = db): Promise<number> {
  const [row] = await dbClient
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.sitePost)
    .where(publishedCondition(siteId));

  return row?.total ?? 0;
}

/**
 * The ids among `postIds` that are posts of the site.
 */
export async function listSitePostIdsAmong(
  siteId: string,
  postIds: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (postIds.length === 0) return [];

  const rows = await dbClient
    .select({ id: schema.sitePost.id })
    .from(schema.sitePost)
    .where(and(eq(schema.sitePost.siteId, siteId), inArray(schema.sitePost.id, postIds)));

  return rows.map((row) => row.id);
}
