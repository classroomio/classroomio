import { and, asc, desc, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';
import { buildKbSearchTsQuery, kbPageSearchVector } from './kb-page-search';
import { kbPageReadableByReaderCondition, type KbReaderScope } from './reader-scope';

export type KbAskCandidate = {
  id: string;
  title: string;
  slug: string | null;
  icon: string | null;
  spaceName: string | null;
  status: 'draft' | 'published';
  plainText: string;
};

const SEARCH_CONFIG = sql.raw(`'english'`);
const LEADING_CHARS = 3000;
const PASSAGE_OPTIONS = 'MaxFragments=4, MaxWords=60, MinWords=25, StartSel="", StopSel="", FragmentDelimiter=" … "';

/**
 * Pages that may answer a question, best match first, each with its opening text and the passages around the
 * matching terms. Only pages the reader's scope covers are returned, never another member's private page.
 * `ownerId` adds that user's own organization pages, private ones included.
 */
export async function searchKbPagesForAsk(params: {
  organizationId: string;
  question: string;
  scope: KbReaderScope;
  ownerId?: string | null;
  limit?: number;
}): Promise<KbAskCandidate[]> {
  const tsQueries = buildKbSearchTsQuery(params.question);
  if (!tsQueries) {
    return [];
  }

  const tsQuery = sql`to_tsquery(${SEARCH_CONFIG}, ${tsQueries.any})`;
  const allTermsQuery = sql`to_tsquery(${SEARCH_CONFIG}, ${tsQueries.all})`;
  const allTermsBonus = sql`CASE WHEN ${kbPageSearchVector} @@ ${allTermsQuery} THEN 1 ELSE 0 END`;
  const rank = sql<number>`ts_rank(${kbPageSearchVector}, ${tsQuery}) + ${allTermsBonus}`;
  const readableInScope = and(kbPageReadableByReaderCondition(params.scope), ne(schema.kbPage.visibility, 'private'))!;
  const ownPages = params.ownerId
    ? and(
        eq(schema.kbPage.ownerId, params.ownerId),
        eq(schema.kbPage.origin, 'organization'),
        eq(schema.kbPage.isTemplate, false),
        isNull(schema.kbPage.deletedAt)
      )
    : undefined;
  const passages = sql<string>`ts_headline(${SEARCH_CONFIG}, ${schema.kbPage.plainText}, ${tsQuery}, ${PASSAGE_OPTIONS})`;

  const rows = await db
    .select({
      id: schema.kbPage.id,
      title: schema.kbPage.title,
      slug: schema.kbPage.slug,
      icon: schema.kbPage.icon,
      spaceName: schema.kbSpace.name,
      status: schema.kbPage.status,
      leadingText: sql<string>`left(${schema.kbPage.plainText}, ${LEADING_CHARS})`,
      passages,
      isLong: sql<boolean>`length(${schema.kbPage.plainText}) > ${LEADING_CHARS}`
    })
    .from(schema.kbPage)
    .leftJoin(schema.kbSpace, eq(schema.kbSpace.id, schema.kbPage.spaceId))
    .where(
      and(
        eq(schema.kbPage.organizationId, params.organizationId),
        ownPages ? or(readableInScope, ownPages) : readableInScope,
        sql`${kbPageSearchVector} @@ ${tsQuery}`
      )
    )
    .orderBy(desc(rank), asc(schema.kbPage.title))
    .limit(params.limit ?? 6);

  return rows.map(({ leadingText, passages: matchedPassages, isLong, ...row }) => {
    const plainText = isLong ? `${leadingText ?? ''} … ${matchedPassages ?? ''}` : (leadingText ?? '');

    return { ...row, plainText };
  });
}

/** Records a question no readable page answered, for the content gaps view. */
export async function insertKbUnansweredQuestion(row: {
  organizationId: string;
  question: string;
  readerScope: KbReaderScope;
  askedBy: string | null;
}) {
  await db.insert(schema.kbUnansweredQuestion).values(row);
}
