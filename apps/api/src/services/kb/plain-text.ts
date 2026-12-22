import { KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import { listKbPageBlockContents, updateKbPagePlainText } from '@cio/db/queries/kb';

const HTML_ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'"
};

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (entity) => HTML_ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Rebuilds the page's searchable text from its blocks, so the public excerpt and search index follow block edits.
 */
export async function syncKbPagePlainText(kbPageId: string) {
  const contents = await listKbPageBlockContents(kbPageId, KB_PAGE_BLOCK_LOCALE);
  const plainText = htmlToPlainText(contents.join(' '));

  await updateKbPagePlainText(kbPageId, plainText);
}
