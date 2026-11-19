import type { TSiteBlock, TSitePageDocument } from '@cio/utils/validation/site';

export function listDocumentBlocks(document: TSitePageDocument): TSiteBlock[] {
  return document.sections.flatMap((section) => section.columns.flatMap((column) => column.blocks));
}
