import { TableOfContents, getHierarchicalIndexes } from '@tiptap/extension-table-of-contents';
import type { Component } from 'svelte';
import { createTableOfContentsBlock } from './table-of-contents-block';

export {
  createTableOfContentsBlock,
  TABLE_OF_CONTENTS_BLOCK_TAG,
  TABLE_OF_CONTENTS_INITIAL_CONTENT
} from './table-of-contents-block';

/**
 * Reads a heading's anchor id from saved HTML. Content saved before `data-toc-id` was kept only has `id`, so that
 * is used as the fallback, which keeps the anchors (and the document) unchanged when the editor opens.
 */
export function readHeadingAnchorId(element: HTMLElement): string | null {
  return element.dataset.tocId || element.id || null;
}

const StableTableOfContents = TableOfContents.extend({
  addGlobalAttributes() {
    return [
      {
        types: this.options.anchorTypes ?? ['heading'],
        attributes: {
          id: {
            default: null,
            renderHTML: (attributes) => ({ id: attributes.id }),
            parseHTML: (element) => element.id || null
          },
          'data-toc-id': {
            default: null,
            renderHTML: (attributes) => ({ 'data-toc-id': attributes['data-toc-id'] }),
            parseHTML: readHeadingAnchorId
          }
        }
      }
    ];
  }
});

export function createTableOfContentsExtensions(component: Component) {
  return [
    StableTableOfContents.configure({
      getIndex: getHierarchicalIndexes,
      onUpdate: () => {}
    }),
    createTableOfContentsBlock(component)
  ];
}
