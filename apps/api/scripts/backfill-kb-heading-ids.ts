/**
 * Gives every heading on kb pages a stable `data-toc-id`, so links to a section keep working after the heading is
 * renamed. New writes get one when they are saved; this covers text saved before that. Headings that already have an
 * id keep it, and anchor ids are left out of citation fingerprints, so no cited page is marked as changed.
 *
 * Idempotent: a second run finds nothing to do.
 *
 * Usage:
 *   pnpm --filter @cio/api backfill:kb-heading-ids              # dry run (default)
 *   pnpm --filter @cio/api backfill:kb-heading-ids -- --execute # apply
 */
import 'dotenv/config';

import { listKbPageBlockLocalesWithHeadings, replaceBlockLocaleContent } from '@cio/db/queries/block';
import { ensureKbHeadingIds } from '@cio/utils/functions/kb-heading-anchors';

const BATCH_SIZE = 500;

const shouldExecute = process.argv.includes('--execute');

async function main() {
  let afterId = 0;
  let scanned = 0;
  let changed = 0;
  let skipped = 0;

  while (true) {
    const rows = await listKbPageBlockLocalesWithHeadings(afterId, BATCH_SIZE);
    if (rows.length === 0) break;

    for (const row of rows) {
      scanned += 1;
      const content = ensureKbHeadingIds(row.content);
      if (content === row.content) continue;

      if (!shouldExecute) {
        changed += 1;
        continue;
      }

      const isReplaced = await replaceBlockLocaleContent(row.id, content, row.content);
      if (isReplaced) changed += 1;
      else skipped += 1;
    }

    afterId = rows[rows.length - 1].id;
  }

  const verb = shouldExecute ? 'Updated' : 'Would update';
  console.log(`${verb} ${changed} of ${scanned} kb page text blocks with headings.`);
  if (skipped > 0) console.log(`Skipped ${skipped} that were edited during the run; run again to cover them.`);
  if (!shouldExecute && changed > 0) console.log('Run again with --execute to apply.');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
