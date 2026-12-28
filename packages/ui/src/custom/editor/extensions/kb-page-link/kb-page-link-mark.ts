import { Mark, mergeAttributes, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import FileTextIcon from '@lucide/svelte/icons/file-text';
import HashIcon from '@lucide/svelte/icons/hash';
import type { Group } from '../slash-command/groups';

export interface KbPageLinkTarget {
  id: string;
  title: string;
  href: string;
  /** Stable id of the heading a link to a section points at, kept in `data-kb-heading`. */
  headingId?: string | null;
}

export interface KbPageLinkOptions {
  /** Pages offered under the `/` menu for a query of at least two characters. */
  searchPages: (query: string) => KbPageLinkTarget[];
  /** Heading of the `/` menu group that lists the matching pages. */
  groupTitle: string;
  /** Opens the linked page; without it the link only carries its href. */
  onOpen?: (target: { id: string; href: string; headingId: string | null }) => void;
  /** Heading of the `/` menu group that offers to link to a section of a matching page. */
  sectionGroupTitle?: string;
  /** Starts picking a heading of `target` to link to; without it the `/` menu offers whole pages only. */
  onPickSection?: (editor: Editor, target: KbPageLinkTarget) => void;
  /**
   * Turns a pasted URL of a kb page, or of a section of one, into a page link. Returns null for URLs it does not
   * recognize, so they paste as usual, or a promise of the link, null when the page cannot be linked.
   */
  resolvePastedUrl?: (url: string) => Promise<KbPageLinkTarget | null> | null;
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

/** The text node of a page link, labelled with the target's title. */
function linkContent(markName: string, target: KbPageLinkTarget) {
  const attrs = { pageId: target.id, href: target.href, headingId: target.headingId ?? null };

  return [{ type: 'text', text: target.title, marks: [{ type: markName, attrs }] }];
}

const MIN_QUERY_LENGTH = 2;
const MAX_RESULTS = 5;
const MAX_SECTION_RESULTS = 3;
const URL_PATTERN = /^(https?:\/\/|\/)\S+$/i;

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
      onOpen: undefined,
      sectionGroupTitle: 'Link to section',
      onPickSection: undefined,
      resolvePastedUrl: undefined
    };
  },

  addStorage() {
    return {
      slashGroups: (query: string) => {
        const normalizedQuery = query.trim();
        if (normalizedQuery.length < MIN_QUERY_LENGTH) return [];

        const targets = this.options.searchPages(normalizedQuery).slice(0, MAX_RESULTS);
        if (targets.length === 0) return [];

        const pageGroup: Group = {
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
        };

        const onPickSection = this.options.onPickSection;
        if (!onPickSection) return [pageGroup];

        const sectionGroup: Group = {
          name: 'kb-page-section-link',
          title: this.options.sectionGroupTitle ?? 'Link to section',
          actions: targets.slice(0, MAX_SECTION_RESULTS).map((target) => ({
            name: `kb-page-section-link-${target.id}`,
            icon: HashIcon,
            tooltip: target.title,
            onClick: (editor: Editor) => onPickSection(editor, target)
          }))
        };

        return [pageGroup, sectionGroup];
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
      headingId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-kb-heading'),
        renderHTML: (attributes) => (attributes.headingId ? { 'data-kb-heading': attributes.headingId } : {})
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
            .insertContent([...linkContent(this.name, target), { type: 'text', text: ' ' }])
            .run()
    };
  },

  addProseMirrorPlugins() {
    const { onOpen, resolvePastedUrl } = this.options;
    const editor = this.editor;
    const plugins: Plugin[] = [];

    if (onOpen) {
      plugins.push(
        new Plugin({
          key: new PluginKey('kbPageLinkOpen'),
          props: {
            handleClick: (_view, _pos, event) => {
              const target = event.target instanceof Element ? event.target.closest('a[data-kb-page-link]') : null;
              const pageId = target?.getAttribute('data-kb-page-link');
              if (!target || !pageId) return false;

              event.preventDefault();
              onOpen({
                id: pageId,
                href: target.getAttribute('href') ?? '',
                headingId: target.getAttribute('data-kb-heading')
              });

              return true;
            }
          }
        })
      );
    }

    if (resolvePastedUrl) {
      plugins.push(
        new Plugin({
          key: new PluginKey('kbPageLinkPaste'),
          props: {
            handlePaste: (view, event) => {
              if (!view.state.selection.empty) return false;

              const text = event.clipboardData?.getData('text/plain')?.trim() ?? '';
              if (!URL_PATTERN.test(text)) return false;

              const pending = resolvePastedUrl(text);
              if (!pending) return false;

              event.preventDefault();
              const from = view.state.selection.from;
              view.dispatch(view.state.tr.insertText(text, from));

              let range = { from, to: from + text.length };
              const followEdits = ({ transaction }: { transaction: Transaction }) => {
                range = { from: transaction.mapping.map(range.from, 1), to: transaction.mapping.map(range.to, -1) };
              };
              editor.on('transaction', followEdits);

              void pending.then((target) => {
                editor.off('transaction', followEdits);
                if (!target || editor.isDestroyed) return;
                if (editor.state.doc.textBetween(range.from, range.to) !== text) return;

                editor.chain().insertContentAt(range, linkContent(this.name, target)).run();
              });

              return true;
            }
          }
        })
      );
    }

    return plugins;
  }
});

export default KbPageLinkMark;
