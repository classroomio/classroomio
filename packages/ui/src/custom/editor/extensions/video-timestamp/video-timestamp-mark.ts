import { Mark, mergeAttributes } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

export interface VideoTimestampTarget {
  assetId: string;
  startSeconds: number;
  label: string;
}

export interface VideoTimestampOptions {
  /** Seeks the video when a timestamp is clicked; without it the timestamp is plain linked text. */
  onSeek?: (target: { assetId: string; startSeconds: number }) => void;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    videoTimestamp: {
      insertVideoTimestamp: (target: VideoTimestampTarget) => ReturnType;
    };
  }
}

const SELECTOR = 'a[data-video-timestamp]';

function parseStartSeconds(value: string | null): number | null {
  if (value === null) return null;

  const seconds = Number(value);

  return Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : null;
}

/** An inline link to a moment in a lesson video, kept in `data-video-timestamp` and `data-start`. */
export const VideoTimestampMark = Mark.create<VideoTimestampOptions>({
  name: 'videoTimestamp',

  priority: 1100,

  inclusive: false,

  addOptions() {
    return { onSeek: undefined };
  },

  addAttributes() {
    return {
      assetId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-video-timestamp'),
        renderHTML: (attributes) => (attributes.assetId ? { 'data-video-timestamp': attributes.assetId } : {})
      },
      startSeconds: {
        default: 0,
        parseHTML: (element) => parseStartSeconds(element.getAttribute('data-start')) ?? 0,
        renderHTML: (attributes) => ({
          'data-start': String(attributes.startSeconds),
          href: `#t=${attributes.startSeconds}`
        })
      }
    };
  },

  parseHTML() {
    return [{ tag: SELECTOR }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { class: 'video-timestamp' }), 0];
  },

  addCommands() {
    return {
      insertVideoTimestamp:
        (target) =>
        ({ chain }) =>
          chain()
            .insertContent([
              {
                type: 'text',
                text: target.label,
                marks: [{ type: this.name, attrs: { assetId: target.assetId, startSeconds: target.startSeconds } }]
              },
              { type: 'text', text: ' ' }
            ])
            .run()
    };
  },

  addProseMirrorPlugins() {
    const { onSeek } = this.options;
    if (!onSeek) return [];

    return [
      new Plugin({
        key: new PluginKey('videoTimestampSeek'),
        props: {
          handleClick: (_view, _pos, event) => {
            const target = event.target instanceof Element ? event.target.closest(SELECTOR) : null;
            const assetId = target?.getAttribute('data-video-timestamp');
            const startSeconds = parseStartSeconds(target?.getAttribute('data-start') ?? null);
            if (!target || !assetId || startSeconds === null) return false;

            event.preventDefault();
            onSeek({ assetId, startSeconds });

            return true;
          }
        }
      })
    ];
  }
});

export default VideoTimestampMark;
