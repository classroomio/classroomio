import { SITE_DOCUMENT_VERSION } from '@cio/utils/validation/site';
import type { TSiteBlock, TSitePageDocument } from '@cio/utils/validation/site';

export function listDocumentBlocks(document: TSitePageDocument): TSiteBlock[] {
  return document.sections.flatMap((section) => section.columns.flatMap((column) => column.blocks));
}

export const EMPTY_SITE_DOCUMENT: TSitePageDocument = { version: SITE_DOCUMENT_VERSION, sections: [] };
