import { diffArrays, diffWordsWithSpace } from 'diff';

export type KbVersionBlockKind =
  | 'heading'
  | 'paragraph'
  | 'bulletItem'
  | 'orderedItem'
  | 'taskItem'
  | 'quote'
  | 'code'
  | 'cell';

export interface KbVersionBlock {
  kind: KbVersionBlockKind;
  level?: number;
  text: string;
}

export interface KbVersionTextPart {
  value: string;
  added?: boolean;
  removed?: boolean;
}

export type KbVersionDiffRow =
  | { status: 'unchanged' | 'added' | 'removed'; block: KbVersionBlock }
  | { status: 'changed'; block: KbVersionBlock; parts: KbVersionTextPart[] };

const BLOCK_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'pre',
  'blockquote',
  'td',
  'th',
  'div',
  'figcaption',
  'hr'
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

interface OpenTag {
  name: string;
  isTask: boolean;
}

function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (/^#x/i.test(code)) return String.fromCodePoint(parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10));

    return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
  });
}

function lastIndexOfTag(stack: OpenTag[], names: string[], before = stack.length) {
  for (let index = before - 1; index >= 0; index--) {
    if (names.includes(stack[index].name)) return index;
  }

  return -1;
}

function kindForStack(stack: OpenTag[]): Pick<KbVersionBlock, 'kind' | 'level'> {
  for (let index = stack.length - 1; index >= 0; index--) {
    const { name, isTask } = stack[index];
    const headingMatch = /^h([1-6])$/.exec(name);
    if (headingMatch) return { kind: 'heading', level: Number(headingMatch[1]) };
    if (name === 'pre') return { kind: 'code' };
    if (name === 'td' || name === 'th') return { kind: 'cell' };
    if (name === 'blockquote') return { kind: 'quote' };
    if (name === 'li') {
      if (isTask) return { kind: 'taskItem' };

      const listIndex = lastIndexOfTag(stack, ['ul', 'ol'], index);

      return { kind: listIndex >= 0 && stack[listIndex].name === 'ol' ? 'orderedItem' : 'bulletItem' };
    }
  }

  return { kind: 'paragraph' };
}

/**
 * Splits rich-text HTML into its text blocks (headings, paragraphs, list items, quotes, code, cells)
 * in document order, so two versions can be compared block by block.
 */
export function htmlToKbVersionBlocks(html: string): KbVersionBlock[] {
  const blocks: KbVersionBlock[] = [];
  const stack: OpenTag[] = [];
  let buffer = '';

  const flush = () => {
    const text = decodeEntities(buffer).replace(/\s+/g, ' ').trim();
    buffer = '';
    if (!text) return;

    blocks.push({ ...kindForStack(stack), text });
  };

  for (const token of (html ?? '').split(/(<[^>]*>)/)) {
    const tagMatch = /^<(\/?)([a-z][a-z0-9]*)([^>]*)>$/i.exec(token);
    if (!tagMatch) {
      if (!token.startsWith('<')) buffer += token;
      continue;
    }

    const [, closing, rawName, attributes] = tagMatch;
    const name = rawName.toLowerCase();
    if (name === 'br') {
      buffer += ' ';
      continue;
    }

    if (!BLOCK_TAGS.has(name) && name !== 'ul' && name !== 'ol') continue;

    flush();
    if (closing) {
      const openIndex = lastIndexOfTag(stack, [name]);
      if (openIndex >= 0) stack.length = openIndex;
      continue;
    }

    if (name === 'hr' || attributes.trim().endsWith('/')) continue;

    const isTask = name === 'li' && /data-(type|checked)=/i.test(attributes);
    stack.push({ name, isTask });
  }

  flush();

  return blocks;
}

function isSameBlock(left: KbVersionBlock, right: KbVersionBlock) {
  return left.kind === right.kind && left.level === right.level && left.text === right.text;
}

function diffBlockText(oldText: string, newText: string): KbVersionTextPart[] {
  return diffWordsWithSpace(oldText, newText).map(({ value, added, removed }) => ({ value, added, removed }));
}

/**
 * Compares two versions of a page block by block. Unchanged blocks stay whole, an edited block is
 * paired with the removed block of the same kind and shows a word-level diff, and the rest are listed
 * as added or removed.
 */
export function buildKbVersionDiff(oldHtml: string, newHtml: string): KbVersionDiffRow[] {
  const oldBlocks = htmlToKbVersionBlocks(oldHtml);
  const newBlocks = htmlToKbVersionBlocks(newHtml);
  const rows: KbVersionDiffRow[] = [];
  let pendingRemoved: KbVersionBlock[] = [];

  const flushRemoved = () => {
    for (const block of pendingRemoved) rows.push({ status: 'removed', block });
    pendingRemoved = [];
  };

  for (const change of diffArrays(oldBlocks, newBlocks, { comparator: isSameBlock })) {
    if (change.removed) {
      pendingRemoved.push(...change.value);
      continue;
    }

    if (!change.added) {
      flushRemoved();
      for (const block of change.value) rows.push({ status: 'unchanged', block });
      continue;
    }

    for (const block of change.value) {
      const pairIndex = pendingRemoved.findIndex(
        (removed) => removed.kind === block.kind && removed.level === block.level
      );
      if (pairIndex < 0) {
        rows.push({ status: 'added', block });
        continue;
      }

      for (const skipped of pendingRemoved.slice(0, pairIndex)) rows.push({ status: 'removed', block: skipped });
      const previous = pendingRemoved[pairIndex];
      pendingRemoved = pendingRemoved.slice(pairIndex + 1);
      rows.push({ status: 'changed', block, parts: diffBlockText(previous.text, block.text) });
    }
    flushRemoved();
  }

  flushRemoved();

  return rows;
}
