import type { TiptapEditor as Editor } from '@cio/ui/custom/editor';
import type { TKbPageCommentAnchor } from '@cio/utils/validation/kb';

export function createThreadId() {
  return crypto.randomUUID();
}

export function buildCommentAnchor(editor: Editor, threadId: string): TKbPageCommentAnchor {
  const { from, to } = editor.state.selection;
  const quotedText = editor.state.doc.textBetween(from, to, ' ').trim();
  const prefixStart = Math.max(0, from - 30);
  const suffixEnd = Math.min(editor.state.doc.content.size, to + 30);
  const prefix = editor.state.doc.textBetween(prefixStart, from, ' ').trim();
  const suffix = editor.state.doc.textBetween(to, suffixEnd, ' ').trim();

  return {
    version: 1,
    threadId,
    quotedText,
    prefix: prefix || undefined,
    suffix: suffix || undefined
  };
}

export function stripCommentMarkFromHtml(html: string, threadId: string): string {
  if (typeof document === 'undefined') {
    return html;
  }

  const template = document.createElement('template');
  template.innerHTML = html;

  template.content.querySelectorAll(`span[data-kb-page-comment="${threadId}"]`).forEach((element) => {
    const parent = element.parentNode;

    if (!parent) {
      return;
    }

    while (element.firstChild) {
      parent.insertBefore(element.firstChild, element);
    }

    parent.removeChild(element);
  });

  return template.innerHTML;
}

export function syncActiveCommentMark(root: HTMLElement | undefined, activeThreadId: string | null) {
  if (!root) {
    return;
  }

  root.querySelectorAll('.kb-page-comment-mark').forEach((element) => {
    element.classList.remove('kb-page-comment-mark-active');
  });

  if (!activeThreadId) {
    return;
  }

  const mark = root.querySelector(`span[data-kb-page-comment="${activeThreadId}"]`);

  if (mark) {
    mark.classList.add('kb-page-comment-mark-active');
  }
}

export function scrollToCommentAnchor(root: HTMLElement, anchor: TKbPageCommentAnchor, activeThreadId?: string | null) {
  const mark = root.querySelector(`span[data-kb-page-comment="${anchor.threadId}"]`);

  if (mark instanceof HTMLElement) {
    mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
    syncActiveCommentMark(root, activeThreadId ?? anchor.threadId);

    return;
  }

  const plainText = root.textContent ?? '';
  const needle = [anchor.prefix, anchor.quotedText, anchor.suffix].filter(Boolean).join('') || anchor.quotedText;
  const index = plainText.indexOf(needle || anchor.quotedText);

  if (index < 0) {
    return;
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let targetNode: Text | null = null;
  let targetOffset = 0;
  const targetIndex = index + (anchor.prefix?.length ?? 0);

  while (walker.nextNode()) {
    const textNode = walker.currentNode as Text;
    const nextOffset = offset + textNode.data.length;

    if (targetIndex >= offset && targetIndex <= nextOffset) {
      targetNode = textNode;
      targetOffset = targetIndex - offset;
      break;
    }

    offset = nextOffset;
  }

  if (!targetNode) {
    return;
  }

  const range = document.createRange();
  range.setStart(targetNode, targetOffset);
  range.setEnd(targetNode, Math.min(targetNode.data.length, targetOffset + anchor.quotedText.length));

  const pulse = document.createElement('span');
  pulse.className = 'kb-page-comment-anchor-pulse';
  range.surroundContents(pulse);
  pulse.scrollIntoView({ behavior: 'smooth', block: 'center' });
  window.setTimeout(() => {
    const parent = pulse.parentNode;

    if (!parent) {
      return;
    }

    while (pulse.firstChild) {
      parent.insertBefore(pulse.firstChild, pulse);
    }

    parent.removeChild(pulse);
    parent.normalize();
  }, 1600);
}

export function reapplyCommentMarkInEditor(editor: Editor, threadId: string, anchor: TKbPageCommentAnchor): boolean {
  if (editor.getHTML().includes(`data-kb-page-comment="${threadId}"`)) {
    return false;
  }

  const doc = editor.state.doc;
  const plainText = doc.textContent;
  const needle = [anchor.prefix, anchor.quotedText, anchor.suffix].filter(Boolean).join('') || anchor.quotedText;
  let matchIndex = plainText.indexOf(needle);
  let quotedStart = matchIndex + (anchor.prefix?.length ?? 0);

  if (matchIndex < 0) {
    matchIndex = plainText.indexOf(anchor.quotedText);
    quotedStart = matchIndex;
  }

  if (matchIndex < 0) {
    return false;
  }

  const quotedEnd = quotedStart + anchor.quotedText.length;
  let textOffset = 0;
  let from = -1;
  let to = -1;

  doc.descendants((node, pos) => {
    if (!node.isText || from >= 0) {
      return;
    }

    const nodeText = node.text ?? '';
    const nodeStart = textOffset;
    const nodeEnd = textOffset + nodeText.length;

    if (from < 0 && quotedStart >= nodeStart && quotedStart < nodeEnd) {
      from = pos + (quotedStart - nodeStart);
    }

    if (to < 0 && quotedEnd > nodeStart && quotedEnd <= nodeEnd) {
      to = pos + (quotedEnd - nodeStart);
    }

    textOffset = nodeEnd;
  });

  if (from < 0 || to < 0 || to <= from) {
    return false;
  }

  return editor.chain().focus().setTextSelection({ from, to }).setKbPageComment({ threadId }).run();
}

interface CommentQuote {
  quotedText: string;
  prefix?: string;
  suffix?: string;
}

const QUOTE_CONTEXT_LENGTH = 30;

/**
 * The text a range selects inside `container`, clipped to it, with the text on either side that tells a repeated
 * quote apart.
 */
export function readCommentQuote(container: Node, range: Range): CommentQuote | null {
  const selected = range.cloneRange();
  if (!container.contains(selected.startContainer)) return null;
  if (!container.contains(selected.endContainer)) selected.setEnd(container, container.childNodes.length);

  const quotedText = selected.toString();
  if (!quotedText.trim()) return null;

  const before = document.createRange();
  before.setStart(container, 0);
  before.setEnd(selected.startContainer, selected.startOffset);
  const after = document.createRange();
  after.setStart(selected.endContainer, selected.endOffset);
  after.setEnd(container, container.childNodes.length);

  return {
    quotedText,
    prefix: before.toString().slice(-QUOTE_CONTEXT_LENGTH),
    suffix: after.toString().slice(0, QUOTE_CONTEXT_LENGTH)
  };
}

export function toCommentAnchor(threadId: string, quote: CommentQuote): TKbPageCommentAnchor {
  const prefix = quote.prefix?.trim();
  const suffix = quote.suffix?.trim();

  return {
    version: 1,
    threadId,
    quotedText: quote.quotedText.trim(),
    prefix: prefix || undefined,
    suffix: suffix || undefined
  };
}

function locateCommentQuote(text: string, quote: CommentQuote): { start: number; end: number } | null {
  const prefix = quote.prefix ?? '';
  const suffix = quote.suffix ?? '';
  const needles: Array<[string, number]> = [
    [prefix + quote.quotedText + suffix, prefix.length],
    [prefix + quote.quotedText, prefix.length],
    [quote.quotedText + suffix, 0],
    [quote.quotedText, 0]
  ];

  for (const [needle, quoteOffset] of needles) {
    const index = text.indexOf(needle);
    if (index < 0) continue;

    const start = index + quoteOffset;

    return { start, end: start + quote.quotedText.length };
  }

  return null;
}

/**
 * Wraps the quoted text of a note's HTML in comment marks, the markup the editor's comment mark parses.
 * @returns the marked HTML, or null when the quote is not in the note.
 */
export function applyCommentMarkToHtml(html: string, threadId: string, quote: CommentQuote): string | null {
  if (html.includes(`data-kb-page-comment="${threadId}"`)) return null;

  const template = document.createElement('template');
  template.innerHTML = html;

  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

  const located = locateCommentQuote(textNodes.map((node) => node.data).join(''), quote);
  if (!located) return null;

  let nodeStart = 0;
  for (const node of textNodes) {
    const nodeEnd = nodeStart + node.data.length;
    const from = Math.max(located.start, nodeStart);
    const to = Math.min(located.end, nodeEnd);
    const segmentStart = nodeStart;
    nodeStart = nodeEnd;
    if (from >= to) continue;

    let segment = node;
    if (from > segmentStart) segment = segment.splitText(from - segmentStart);
    if (to < nodeEnd) segment.splitText(to - from);
    if (!segment.data.trim()) continue;

    const mark = document.createElement('span');
    mark.setAttribute('data-kb-page-comment', threadId);
    mark.className = 'kb-page-comment-mark';
    segment.replaceWith(mark);
    mark.append(segment);
  }

  return template.innerHTML;
}
