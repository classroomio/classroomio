/**
 * Moves each organization's "Why use the ClassroomIO Knowledge Base" welcome page to the current template, but only
 * while its body still equals an earlier template apart from heading ids. Pages anyone edited, extended or emptied are
 * left alone, and so is a page edited while this runs. Heading ids are kept, so links to a section keep working.
 *
 * Idempotent: a second run finds nothing to do.
 *
 * Usage:
 *   pnpm --filter @cio/api refresh:kb-welcome-page              # dry run (default)
 *   pnpm --filter @cio/api refresh:kb-welcome-page -- --execute # apply
 */
import 'dotenv/config';

import { listKbWelcomePages } from '@cio/db/queries/kb';
import { refreshKbWelcomePage, type TKbWelcomePageRefresh } from '@api/services/kb/welcome';

const BATCH_SIZE = 500;

const shouldExecute = process.argv.includes('--execute');

async function main() {
  const counts: Record<TKbWelcomePageRefresh, number> = { current: 0, edited: 0, outdated: 0, refreshed: 0 };
  let afterOrganizationId: string | null = null;

  while (true) {
    const rows = await listKbWelcomePages(afterOrganizationId, BATCH_SIZE);
    if (rows.length === 0) break;

    for (const row of rows) {
      const result = await refreshKbWelcomePage(row.kbPageId, shouldExecute);
      counts[result] += 1;
    }

    afterOrganizationId = rows[rows.length - 1].organizationId;
  }

  const scanned = counts.current + counts.edited + counts.outdated + counts.refreshed;
  const verb = shouldExecute ? 'Refreshed' : 'Would refresh';
  const changed = shouldExecute ? counts.refreshed : counts.outdated;
  console.log(`${verb} ${changed} of ${scanned} welcome pages.`);
  console.log(`Already current: ${counts.current}. Edited, left alone: ${counts.edited}.`);
  if (!shouldExecute && changed > 0) console.log('Run again with --execute to apply.');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
