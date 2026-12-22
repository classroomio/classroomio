import { and, asc, desc, eq, ne, or, sql } from 'drizzle-orm';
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
const MAX_CANDIDATE_CHARS = 6000;

/**
 * Pages that may answer a question, best match first. Only pages the reader may read are returned; for the team,
 * another member's private page is never included. `userId` is the asking team member, if any.
 */
export async function searchKbPagesForAsk(params: {
  organizationId: string;
  question: string;
  scope: KbReaderScope;
  userId?: string | null;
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
  const visibleToAsker = params.userId
    ? or(ne(schema.kbPage.visibility, 'private'), eq(schema.kbPage.ownerId, params.userId))!
    : ne(schema.kbPage.visibility, 'private');

  const rows = await db
    .select({
      id: schema.kbPage.id,
      title: schema.kbPage.title,
      slug: schema.kbPage.slug,
      icon: schema.kbPage.icon,
      spaceName: schema.kbSpace.name,
      status: schema.kbPage.status,
      plainText: sql<string>`left(${schema.kbPage.plainText}, ${MAX_CANDIDATE_CHARS})`
    })
    .from(schema.kbPage)
    .leftJoin(schema.kbSpace, eq(schema.kbSpace.id, schema.kbPage.spaceId))
    .where(
      and(
        eq(schema.kbPage.organizationId, params.organizationId),
        kbPageReadableByReaderCondition(params.scope),
        visibleToAsker,
        sql`${kbPageSearchVector} @@ ${tsQuery}`
      )
    )
    .orderBy(desc(rank), asc(schema.kbPage.title))
    .limit(params.limit ?? 6);

  return rows.map((row) => ({ ...row, plainText: row.plainText ?? '' }));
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
