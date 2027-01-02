import { isKbPageContentEmpty } from './kb-page-content-utils';
import type { KbPageMode } from './types';

const TRAILING_EMPTY_PARAGRAPHS = /(?:\s*<p\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>)+\s*$/i;

interface KbPageOpening {
  canEditContent: boolean;
  requestedMode: string | null;
  isTemplate: boolean;
  isPersonalNote: boolean;
  isEmpty: boolean;
}

interface KbPageReadingBlock {
  type: string;
  content: string;
}

/**
 * The mode a page opens in. Pages open for reading; a viewer who can edit lands in the editor only when there is
 * nothing to read yet, when they asked for it (a page they just created), or when the page is their own material:
 * a template or a personal note.
 */
export function resolveKbPageOpeningMode(opening: KbPageOpening): KbPageMode {
  if (!opening.canEditContent) return 'view';

  const opensInEditor =
    opening.requestedMode === 'edit' || opening.isEmpty || opening.isTemplate || opening.isPersonalNote;

  return opensInEditor ? 'edit' : 'view';
}

export function trimTrailingEmptyParagraphs(html: string): string {
  return html.replace(TRAILING_EMPTY_PARAGRAPHS, '');
}

/** Drops empty Note blocks and the empty paragraphs the editor leaves at the end of a note. */
export function toKbPageReadingBlocks<T extends KbPageReadingBlock>(blocks: T[]): T[] {
  return blocks
    .map((block) => (block.type === 'note' ? { ...block, content: trimTrailingEmptyParagraphs(block.content) } : block))
    .filter((block) => block.type !== 'note' || !isKbPageContentEmpty(block.content));
}

export function isKbPageBlocksEmpty(blocks: KbPageReadingBlock[]): boolean {
  return toKbPageReadingBlocks(blocks).length === 0;
}

interface KbPageScrollAnchor {
  blockId: string;
  offset: number;
}

/** The first block still visible at the top of the scroll container, and how far below the top it sits. */
export function readKbPageScrollAnchor(scroller: HTMLElement): KbPageScrollAnchor | null {
  const top = scroller.getBoundingClientRect().top;

  for (const element of scroller.querySelectorAll<HTMLElement>('[data-block-id]')) {
    const bounds = element.getBoundingClientRect();
    if (bounds.bottom <= top || !element.dataset.blockId) continue;

    return { blockId: element.dataset.blockId, offset: bounds.top - top };
  }

  return null;
}

function restoreKbPageScrollAnchor(scroller: HTMLElement, anchor: KbPageScrollAnchor) {
  const element = scroller.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(anchor.blockId)}"]`);
  if (!element) return;

  const top = scroller.getBoundingClientRect().top;
  scroller.scrollTop += element.getBoundingClientRect().top - top - anchor.offset;
}

/**
 * Holds the anchored block in place while the swapped-in layout settles (editors and embeds size themselves after
 * mounting), and lets go once the reader scrolls or `settleMs` passes.
 */
export function holdKbPageScrollAnchor(scroller: HTMLElement, anchor: KbPageScrollAnchor | null, settleMs = 800) {
  if (!anchor) return;

  const content = scroller.firstElementChild ?? scroller;
  const restore = () => restoreKbPageScrollAnchor(scroller, anchor);
  const observer = new ResizeObserver(restore);
  const release = () => {
    observer.disconnect();
    clearTimeout(timer);
    scroller.removeEventListener('wheel', release);
    scroller.removeEventListener('touchmove', release);
  };
  const timer = setTimeout(release, settleMs);

  restore();
  observer.observe(content);
  scroller.addEventListener('wheel', release, { passive: true });
  scroller.addEventListener('touchmove', release, { passive: true });
}
