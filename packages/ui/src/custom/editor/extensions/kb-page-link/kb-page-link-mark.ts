import { Mark, mergeAttributes, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import FileTextIcon from '@lucide/svelte/icons/file-text';
import type { Group } from '../slash-command/groups';

export interface KbPageLinkTarget {
  id: string;
  title: string;
  href: string;
}

export interface KbPageLinkOptions {
  /** Pages offered under the `/` menu for a query of at least two characters. */
  searchPages: (query: string) => KbPageLinkTarget[];
  /** Heading of the `/` menu group that lists the matching pages. */
  groupTitle: string;
  /** Opens the linked page; without it the link only carries its href. */
  onOpen?: (target: { id: string; href: string }) => void;
}

export interface KbPageLinkStorage {
  slashGroups: (query: string) => Group[];
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    kbPageLink: {
      insertKbPageLink: (target: KbPageLinkTarget) => ReturnType;
    };
  }

  interface Storage {
    kbPageLink: KbPageLinkStorage;
  }
}

const MIN_QUERY_LENGTH = 2;
const MAX_RESULTS = 5;

/**
 * An inline link to another kb page. The HTML keeps the target id in `data-kb-page-link`, so the page's
 * stored text can be searched for the pages that link to it.
 */
export const KbPageLinkMark = Mark.create<KbPageLinkOptions, KbPageLinkStorage>({
  name: 'kbPageLink',

  priority: 1100,

  inclusive: false,

  addOptions() {
    return {
      searchPages: () => [],
      groupTitle: 'Link to page',
      onOpen: undefined
    };
  },

  addStorage() {
    return {
      slashGroups: (query: string) => {
        const normalizedQuery = query.trim();
        if (normalizedQuery.length < MIN_QUERY_LENGTH) return [];

        const targets = this.options.searchPages(normalizedQuery).slice(0, MAX_RESULTS);
        if (targets.length === 0) return [];

        return [
          {
            name: 'kb-page-link',
            title: this.options.groupTitle,
            actions: targets.map((target) => ({
              name: `kb-page-link-${target.id}`,
              icon: FileTextIcon,
              tooltip: target.title,
              onClick: (editor: Editor) => {
                editor.chain().focus().insertKbPageLink(target).run();
              }
            }))
          }
        ];
      }
    };
  },

  addAttributes() {
    return {
      pageId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-kb-page-link'),
        renderHTML: (attributes) => (attributes.pageId ? { 'data-kb-page-link': attributes.pageId } : {})
      },
      href: {
        default: null,
        parseHTML: (element) => element.getAttribute('href'),
        renderHTML: (attributes) => (attributes.href ? { href: attributes.href } : {})
      }
    };
  },

  parseHTML() {
    return [{ tag: 'a[data-kb-page-link]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { class: 'kb-page-link' }), 0];
  },

  addCommands() {
    return {
      insertKbPageLink:
        (target) =>
        ({ chain }) =>
          chain()
            .insertContent([
              {
                type: 'text',
                text: target.title,
                marks: [{ type: this.name, attrs: { pageId: target.id, href: target.href } }]
              },
              { type: 'text', text: ' ' }
            ])
            .run()
    };
  },

  addProseMirrorPlugins() {
    const onOpen = this.options.onOpen;
    if (!onOpen) return [];

    return [
      new Plugin({
        key: new PluginKey('kbPageLinkOpen'),
        props: {
          handleClick: (_view, _pos, event) => {
            const target = event.target instanceof Element ? event.target.closest('a[data-kb-page-link]') : null;
            const pageId = target?.getAttribute('data-kb-page-link');
            if (!target || !pageId) return false;

            event.preventDefault();
            onOpen({ id: pageId, href: target.getAttribute('href') ?? '' });

            return true;
          }
        }
      })
    ];
  }
});

export default KbPageLinkMark;
