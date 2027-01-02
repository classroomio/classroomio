import { Mark, mergeAttributes } from '@tiptap/core';

export interface KbPageCommentMarkOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    kbPageComment: {
      setKbPageComment: (attributes: { threadId: string }) => ReturnType;
      unsetKbPageComment: (attributes?: { threadId?: string }) => ReturnType;
    };
  }
}

export const KbPageCommentMark = Mark.create<KbPageCommentMarkOptions>({
  name: 'kbPageComment',

  addOptions() {
    return {
      HTMLAttributes: {}
    };
  },

  addAttributes() {
    return {
      threadId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-kb-page-comment'),
        renderHTML: (attributes) => {
          if (!attributes.threadId) {
            return {};
          }

          return {
            'data-kb-page-comment': attributes.threadId
          };
        }
      }
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-kb-page-comment]'
      }
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        class: 'kb-page-comment-mark'
      }),
      0
    ];
  },

  addCommands() {
    return {
      setKbPageComment:
        (attributes) =>
        ({ commands }) => {
          return commands.setMark(this.name, attributes);
        },
      unsetKbPageComment:
        (attributes) =>
        ({ commands, state }) => {
          if (attributes?.threadId) {
            return commands.command(({ tr }) => {
              const { doc } = state;
              let changed = false;

              doc.descendants((node, pos) => {
                if (!node.isText) {
                  return;
                }

                node.marks.forEach((mark) => {
                  if (mark.type.name === this.name && mark.attrs.threadId === attributes.threadId) {
                    tr.removeMark(pos, pos + node.nodeSize, mark.type);
                    changed = true;
                  }
                });
              });

              return changed;
            });
          }

          return commands.unsetMark(this.name);
        }
    };
  }
});

export default KbPageCommentMark;
