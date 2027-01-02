import { and, asc, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';
import type { TKbPageStatus, TLocale } from '../../types';
import { kbPageReadableByReaderCondition, type KbReaderScope } from './reader-scope';

export type PublicKbSearchHit = {
  id: string;
  title: string;
  slug: string;
  icon: string | null;
  snippet: string;
};

const SEARCH_CONFIG = sql.raw(`'english'`);
const MAX_QUERY_TERMS = 8;
export const KB_SEARCH_HIGHLIGHT_START = '<mark>';
export const KB_SEARCH_HIGHLIGHT_END = '</mark>';

/**
 * The weighted document the public search index is built on. Titles weigh more than body text.
 * Keep in sync with idx_kb_page_public_search in the schema.
 */
export const kbPageSearchVector = sql`(setweight(to_tsvector(${SEARCH_CONFIG}, coalesce(${schema.kbPage.title}, '')), 'A') || setweight(to_tsvector(${SEARCH_CONFIG}, coalesce(${schema.kbPage.plainText}, '')), 'B'))`;

/**
 * Turns free text into prefix tsqueries: `all` needs every word, `any` needs one. Only letters and digits
 * survive, so both are always valid tsquery syntax.
 */
export function buildKbSearchTsQuery(query: string): { all: string; any: string } | null {
  const terms = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const prefixes = terms.slice(0, MAX_QUERY_TERMS).map((term) => `${term}:*`);
  if (prefixes.length === 0) {
    return null;
  }

  return { all: prefixes.join(' & '), any: prefixes.join(' | ') };
}

function escapeLikePattern(value: string) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * Full-text search over an organization's public pages with a highlighted snippet. A page matching any word is
 * returned; pages matching every word, then title substring matches, rank first. The title substring match also
 * covers queries made only of stop words.
 */
export async function searchPublicKbPages(
  organizationId: string,
  query: string,
  scope: KbReaderScope,
  limit = 10
): Promise<PublicKbSearchHit[]> {
  const tsQueries = buildKbSearchTsQuery(query);
  if (!tsQueries) {
    return [];
  }

  const tsQuery = sql`to_tsquery(${SEARCH_CONFIG}, ${tsQueries.any})`;
  const allTermsQuery = sql`to_tsquery(${SEARCH_CONFIG}, ${tsQueries.all})`;
  const titlePattern = `%${escapeLikePattern(query.trim())}%`;
  const titleMatch = sql`${schema.kbPage.title} ILIKE ${titlePattern}`;
  const allTermsBonus = sql`CASE WHEN ${kbPageSearchVector} @@ ${allTermsQuery} THEN 1 ELSE 0 END`;
  const titleBonus = sql`CASE WHEN ${titleMatch} THEN 1 ELSE 0 END`;
  const rank = sql<number>`ts_rank(${kbPageSearchVector}, ${tsQuery}) + ${allTermsBonus} + ${titleBonus}`;
  const headlineOptions = `MaxWords=28, MinWords=12, ShortWord=2, MaxFragments=1, StartSel=${KB_SEARCH_HIGHLIGHT_START}, StopSel=${KB_SEARCH_HIGHLIGHT_END}`;
  const snippet = sql<string>`ts_headline(${SEARCH_CONFIG}, left(${schema.kbPage.plainText}, 4000), ${tsQuery}, ${headlineOptions})`;

  const rows = await db
    .select({
      id: schema.kbPage.id,
      title: schema.kbPage.title,
      slug: schema.kbPage.slug,
      icon: schema.kbPage.icon,
      snippet
    })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.organizationId, organizationId),
        kbPageReadableByReaderCondition(scope),
        sql`${schema.kbPage.slug} IS NOT NULL`,
        sql`(${kbPageSearchVector} @@ ${tsQuery} OR ${titleMatch})`
      )
    )
    .orderBy(desc(rank), asc(schema.kbPage.title))
    .limit(limit);

  return rows.map((row) => ({ ...row, slug: row.slug ?? '', snippet: row.snippet ?? '' }));
}

/** Returns the page's block text in one locale, in reading order. */
export async function listKbPageBlockContents(kbPageId: string, locale: TLocale): Promise<string[]> {
  const rows = await db
    .select({ content: schema.blockLocale.content })
    .from(schema.blockPlacement)
    .innerJoin(schema.block, and(eq(schema.block.id, schema.blockPlacement.blockId), isNull(schema.block.deletedAt)))
    .innerJoin(
      schema.blockLocale,
      and(eq(schema.blockLocale.blockId, schema.block.id), eq(schema.blockLocale.locale, locale))
    )
    .where(eq(schema.blockPlacement.kbPageId, kbPageId))
    .orderBy(asc(schema.blockPlacement.position));

  return rows.map((row) => row.content ?? '').filter(Boolean);
}

export async function updateKbPagePlainText(kbPageId: string, plainText: string) {
  await db.update(schema.kbPage).set({ plainText }).where(eq(schema.kbPage.id, kbPageId));
}

export type KbPageActorSearchHit = {
  id: string;
  title: string;
  icon: string | null;
  status: TKbPageStatus;
  spaceId: string | null;
  spaceName: string | null;
  snippet: string;
};

/**
 * Full-text search over the organization pages one person may read: their own live pages plus the space pages
 * their reader scope covers (drafts only for the team). Ranked like the help center search.
 */
export async function searchKbPagesForActor(params: {
  organizationId: string;
  userId: string;
  scope: KbReaderScope;
  query: string;
  spaceId?: string;
  limit: number;
}): Promise<KbPageActorSearchHit[]> {
  const tsQueries = buildKbSearchTsQuery(params.query);
  if (!tsQueries) {
    return [];
  }

  const tsQuery = sql`to_tsquery(${SEARCH_CONFIG}, ${tsQueries.any})`;
  const allTermsQuery = sql`to_tsquery(${SEARCH_CONFIG}, ${tsQueries.all})`;
  const titlePattern = `%${escapeLikePattern(params.query.trim())}%`;
  const titleMatch = sql`${schema.kbPage.title} ILIKE ${titlePattern}`;
  const allTermsBonus = sql`CASE WHEN ${kbPageSearchVector} @@ ${allTermsQuery} THEN 1 ELSE 0 END`;
  const titleBonus = sql`CASE WHEN ${titleMatch} THEN 1 ELSE 0 END`;
  const rank = sql<number>`ts_rank(${kbPageSearchVector}, ${tsQuery}) + ${allTermsBonus} + ${titleBonus}`;
  const headlineOptions = `MaxWords=28, MinWords=12, ShortWord=2, MaxFragments=1, StartSel=${KB_SEARCH_HIGHLIGHT_START}, StopSel=${KB_SEARCH_HIGHLIGHT_END}`;
  const snippet = sql<string>`ts_headline(${SEARCH_CONFIG}, left(${schema.kbPage.plainText}, 4000), ${tsQuery}, ${headlineOptions})`;
  const conditions: SQL[] = [
    eq(schema.kbPage.organizationId, params.organizationId),
    eq(schema.kbPage.origin, 'organization'),
    eq(schema.kbPage.isTemplate, false),
    isNull(schema.kbPage.deletedAt),
    or(eq(schema.kbPage.ownerId, params.userId), kbPageReadableByReaderCondition(params.scope))!,
    sql`(${kbPageSearchVector} @@ ${tsQuery} OR ${titleMatch})`
  ];

  if (params.spaceId) {
    conditions.push(eq(schema.kbPage.spaceId, params.spaceId));
  }

  try {
    const rows = await db
      .select({
        id: schema.kbPage.id,
        title: schema.kbPage.title,
        icon: schema.kbPage.icon,
        status: schema.kbPage.status,
        spaceId: schema.kbPage.spaceId,
        spaceName: schema.kbSpace.name,
        snippet
      })
      .from(schema.kbPage)
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(and(...conditions))
      .orderBy(desc(rank), asc(schema.kbPage.title))
      .limit(params.limit);

    return rows.map((row) => ({ ...row, snippet: row.snippet ?? '' }));
  } catch (error) {
    console.error('searchKbPagesForActor error:', error);
    throw new Error('Failed to search pages');
  }
}
