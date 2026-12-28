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
 * Rows edited in the last `--min-age-minutes` (default 15) are skipped, because a comment
 * being written saves its mark before its thread exists.
 *
 * Usage:
 *   pnpm --filter @cio/db db:strip-orphan-kb-comment-marks           # report only
 *   pnpm --filter @cio/db db:strip-orphan-kb-comment-marks --apply   # write changes
 */

const apply = process.argv.includes('--apply');
const minAgeArg = process.argv.find((arg) => arg.startsWith('--min-age-minutes='));
const minAgeMinutes = Number(minAgeArg?.split('=')[1] ?? 15);
const cutoff = new Date(Date.now() - minAgeMinutes * 60_000).toISOString();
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
    WHERE content LIKE ${MARK_PATTERN} AND updated_at < ${cutoff}::timestamptz
  `)) as unknown as MarkedRow[];
}

async function loadMarkedBlockLocales(): Promise<MarkedRow[]> {
  return (await db.execute(sql`
    SELECT bl.id::text AS id, bl.content,
      array_remove(array_agg(DISTINCT bp.kb_page_id::text), NULL) AS "pageIds"
    FROM block_locale bl
    LEFT JOIN block_placement bp ON bp.block_id = bl.block_id
    WHERE bl.content LIKE ${MARK_PATTERN} AND bl.updated_at < ${cutoff}::timestamptz
    GROUP BY bl.id, bl.content
  `)) as unknown as MarkedRow[];
}

function stripRow(row: MarkedRow, threadIdsByPage: Map<string, Set<string>>): string {
  const pageIds = row.pageIds ?? [];

  return stripKbPageCommentMarks(row.content, (threadId) =>
    pageIds.some((pageId) => threadIdsByPage.get(pageId)?.has(threadId))
  );
}

function affectedRows(result: unknown): number {
  return (result as { count?: number }).count ?? 0;
}

async function stripOrphanKbCommentMarks() {
  const pages = await loadMarkedPages();
  const blockLocales = await loadMarkedBlockLocales();
  const threadIdsByPage = await loadThreadIdsByPage();

  const pageChanges = pages
    .map((row) => ({ row, next: stripRow(row, threadIdsByPage) }))
    .filter(({ row, next }) => next !== row.content);
  const blockChanges = blockLocales
    .map((row) => ({ row, next: stripRow(row, threadIdsByPage) }))
    .filter(({ row, next }) => next !== row.content);

  console.log(`${apply ? 'APPLY' : 'DRY RUN'}: orphan comment marks in rows unchanged for ${minAgeMinutes} minutes`);
  console.table({
    kb_page: { withMarks: pages.length, toClean: pageChanges.length },
    block_locale: { withMarks: blockLocales.length, toClean: blockChanges.length }
  });

  if (!apply) return;

  const updated = await db.transaction(async (tx) => {
    let pageRows = 0;
    let blockRows = 0;

    for (const { row, next } of pageChanges) {
      const result = await tx.execute(
        sql`UPDATE kb_page SET content = ${next} WHERE id = ${row.id}::uuid AND content = ${row.content}`
      );
      pageRows += affectedRows(result);
    }

    for (const { row, next } of blockChanges) {
      const result = await tx.execute(
        sql`UPDATE block_locale SET content = ${next} WHERE id = ${row.id}::bigint AND content = ${row.content}`
      );
      blockRows += affectedRows(result);
    }

    return { pageRows, blockRows };
  });

  const skipped = pageChanges.length + blockChanges.length - updated.pageRows - updated.blockRows;
  console.log(
    `Cleaned ${updated.pageRows} kb_page and ${updated.blockRows} block_locale rows; ${skipped} changed during the run and were skipped.`
  );
}

stripOrphanKbCommentMarks()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('stripOrphanKbCommentMarks failed:', error);
    process.exit(1);
  });
