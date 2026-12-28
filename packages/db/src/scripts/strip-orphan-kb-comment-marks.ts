import { db } from '../drizzle';
import { sql } from 'drizzle-orm';
import { stripKbPageCommentMarks } from '@cio/utils/functions/kb-page-comment-marks';

/**
 * Removes inline comment highlights whose comment thread does not exist.
 *
 * An abandoned inline comment could leave its `data-kb-page-comment` mark saved in a
 * Knowledge Base page (`kb_page.content`) or one of its blocks (`block_locale.content`).
 * Marks pointing at a thread of the same page are kept, so the script is idempotent.
 * Blocks with no Knowledge Base placement (for example, copied into a lesson) keep no marks.
 *
 * Usage:
 *   pnpm --filter @cio/db db:strip-orphan-kb-comment-marks           # report only
 *   pnpm --filter @cio/db db:strip-orphan-kb-comment-marks --apply   # write changes
 */

const apply = process.argv.includes('--apply');
const MARK_PATTERN = '%data-kb-page-comment=%';

type MarkedRow = { id: string; content: string; pageIds: string[] | null };

async function loadThreadIdsByPage(): Promise<Map<string, Set<string>>> {
  const rows = (await db.execute(
    sql`SELECT id::text AS id, kb_page_id::text AS page_id FROM kb_page_comment_thread`
  )) as unknown as Array<{ id: string; page_id: string }>;
  const threadIdsByPage = new Map<string, Set<string>>();

  for (const row of rows) {
    const threadIds = threadIdsByPage.get(row.page_id) ?? new Set<string>();
    threadIds.add(row.id);
    threadIdsByPage.set(row.page_id, threadIds);
  }

  return threadIdsByPage;
}

async function loadMarkedPages(): Promise<MarkedRow[]> {
  return (await db.execute(sql`
    SELECT id::text AS id, content, ARRAY[id::text] AS "pageIds"
    FROM kb_page
    WHERE content LIKE ${MARK_PATTERN}
  `)) as unknown as MarkedRow[];
}

async function loadMarkedBlockLocales(): Promise<MarkedRow[]> {
  return (await db.execute(sql`
    SELECT bl.id::text AS id, bl.content,
      array_remove(array_agg(DISTINCT bp.kb_page_id::text), NULL) AS "pageIds"
    FROM block_locale bl
    LEFT JOIN block_placement bp ON bp.block_id = bl.block_id
    WHERE bl.content LIKE ${MARK_PATTERN}
    GROUP BY bl.id, bl.content
  `)) as unknown as MarkedRow[];
}

function stripRow(row: MarkedRow, threadIdsByPage: Map<string, Set<string>>): string {
  const pageIds = row.pageIds ?? [];

  return stripKbPageCommentMarks(row.content, (threadId) =>
    pageIds.some((pageId) => threadIdsByPage.get(pageId)?.has(threadId))
  );
}

async function stripOrphanKbCommentMarks() {
  const threadIdsByPage = await loadThreadIdsByPage();
  const pages = await loadMarkedPages();
  const blockLocales = await loadMarkedBlockLocales();

  const pageChanges = pages
    .map((row) => ({ row, next: stripRow(row, threadIdsByPage) }))
    .filter(({ row, next }) => next !== row.content);
  const blockChanges = blockLocales
    .map((row) => ({ row, next: stripRow(row, threadIdsByPage) }))
    .filter(({ row, next }) => next !== row.content);

  console.log(`${apply ? 'APPLY' : 'DRY RUN'}: orphan comment marks`);
  console.table({
    kb_page: { withMarks: pages.length, toClean: pageChanges.length },
    block_locale: { withMarks: blockLocales.length, toClean: blockChanges.length }
  });

  if (!apply) return;

  await db.transaction(async (tx) => {
    for (const { row, next } of pageChanges) {
      await tx.execute(
        sql`UPDATE kb_page SET content = ${next} WHERE id = ${row.id}::uuid AND content = ${row.content}`
      );
    }

    for (const { row, next } of blockChanges) {
      await tx.execute(
        sql`UPDATE block_locale SET content = ${next} WHERE id = ${row.id}::bigint AND content = ${row.content}`
      );
    }
  });

  console.log(`Cleaned ${pageChanges.length} kb_page and ${blockChanges.length} block_locale rows.`);
}

stripOrphanKbCommentMarks()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('stripOrphanKbCommentMarks failed:', error);
    process.exit(1);
  });
