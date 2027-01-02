const COMMENT_MARK_OPEN_TAG = /<span\b[^>]*\bdata-kb-page-comment="([^"]*)"[^>]*>/gi;
const SPAN_TAG = /<span\b[^>]*>|<\/span\s*>/gi;

function findClosingSpan(html: string, from: number): { start: number; end: number } | null {
  const spanTag = new RegExp(SPAN_TAG.source, 'gi');
  spanTag.lastIndex = from;
  let depth = 1;

  for (let match = spanTag.exec(html); match; match = spanTag.exec(html)) {
    depth += match[0].startsWith('</') ? -1 : 1;

    if (depth === 0) {
      return { start: match.index, end: match.index + match[0].length };
    }
  }

  return null;
}

/**
 * Unwraps inline comment marks whose thread id fails `keep`, leaving their text in place.
 * Marks that pass `keep` and all other markup are returned unchanged.
 */
export function stripKbPageCommentMarks(html: string, keep: (threadId: string) => boolean): string {
  let result = html;
  let searchFrom = 0;

  while (true) {
    const openTag = new RegExp(COMMENT_MARK_OPEN_TAG.source, 'gi');
    openTag.lastIndex = searchFrom;
    const match = openTag.exec(result);

    if (!match) return result;

    const openEnd = match.index + match[0].length;

    if (keep(match[1])) {
      searchFrom = openEnd;
      continue;
    }

    const close = findClosingSpan(result, openEnd);

    if (!close) return result;

    result = result.slice(0, match.index) + result.slice(openEnd, close.start) + result.slice(close.end);
    searchFrom = match.index;
  }
}
