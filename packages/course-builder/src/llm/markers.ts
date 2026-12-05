import type { CitedTextPart, ContentPart, SourceDocument, SourceSpan } from './types';

/** What a cited request is asked after the role's own system prompt: how to name the blocks it used. */
export const MARKER_INSTRUCTION = [
  'Citations: the sources are numbered, and so is each of their blocks ([3.2] is block 2 of source 3).',
  'End every sentence that states a fact with the ids of the blocks that state it, like [3.2], [3.2-3.4] or [3.2][5.1].',
  'Use only ids shown. Never put an id on a heading.'
].join('\n');

/** Every source of the request, in the order `renderParts` numbers them from 1. */
export function sourcesOf(content: ContentPart[]): SourceDocument[] {
  return content.flatMap((part) => (part.type === 'sources' ? part.sources : []));
}

function attribute(value: string): string {
  return value.replace(/[<>"]/g, ' ');
}

/**
 * The request's content part by part: text parts as they are, sources as numbered blocks the markers can name. Sources
 * are numbered from 1 across the parts.
 */
export function renderParts(content: ContentPart[]): Array<{ text: string; cache: boolean }> {
  let sourceNumber = 0;

  return content.map((part) => {
    if (part.type === 'text') return { text: part.text, cache: part.cache === true };

    const text = part.sources
      .map((source) => {
        sourceNumber += 1;
        const blocks = source.blocks.map((block, index) => `[${sourceNumber}.${index + 1}] ${block}`).join('\n');

        return `<source n="${sourceNumber}" title="${attribute(source.title)}" url="${attribute(source.url)}">\n${blocks}\n</source>`;
      })
      .join('\n');

    return { text, cache: false };
  });
}

/** The request's content as one prompt: text parts as they are, sources as numbered blocks the markers can name. */
export function renderContent(content: ContentPart[]): string {
  return renderParts(content)
    .map((part) => part.text)
    .join('\n\n');
}

const ITEM = String.raw`\d+\.\d+(?:\s*[-–]\s*(?:\d+\.)?\d+)?`;
const BRACKET = String.raw`\[\s*${ITEM}(?:\s*[,;]\s*${ITEM})*\s*\]`;
const MARKER_GROUP = new RegExp(String.raw`(?:[ \t]*${BRACKET})+`, 'g');
const ITEM_PATTERN = new RegExp(ITEM, 'g');
const TRAILING_PUNCTUATION = /^[.,;:!?。]+/;

export interface ParsedMarkers {
  parts: CitedTextPart[];
  /** Markers kept as citations. */
  markers: number;
  /** Marker ids naming no shown block, or put on a heading; each is dropped. */
  markerErrors: number;
}

/** The span an id names (`3.2` or `3.2-3.4`), or null when it names no shown block or crosses sources. */
function spanOf(item: string, sources: SourceDocument[]): SourceSpan | null {
  const match = /^(\d+)\.(\d+)(?:\s*[-–]\s*(?:(\d+)\.)?(\d+))?$/.exec(item.trim());
  if (!match) return null;

  const sourceNumber = Number(match[1]);
  const first = Number(match[2]);
  const endSource = match[3] ? Number(match[3]) : sourceNumber;
  const last = match[4] ? Number(match[4]) : first;
  const source = sources[sourceNumber - 1];
  if (!source || endSource !== sourceNumber) return null;

  const [start, end] = first <= last ? [first, last] : [last, first];
  if (start < 1 || end > source.blocks.length) return null;

  return { sourceIndex: sourceNumber - 1, startBlockIndex: start - 1, endBlockIndex: end };
}

function onHeadingLine(text: string, index: number): boolean {
  const lineStart = text.lastIndexOf('\n', index - 1) + 1;

  return /^\s{0,3}#/.test(text.slice(lineStart, index));
}

/**
 * Strips the block-id markers a model wrote and returns the text as cited parts: each part runs to the end of a marker
 * group (taking a full stop written after the marker) and carries the spans the group names. Unknown ids and ids on a
 * heading are dropped and counted.
 */
export function parseMarkers(text: string, sources: SourceDocument[]): ParsedMarkers {
  const parts: CitedTextPart[] = [];
  let cursor = 0;
  let markers = 0;
  let markerErrors = 0;

  for (const match of text.matchAll(MARKER_GROUP)) {
    const before = text.slice(cursor, match.index);
    const items = match[0].match(ITEM_PATTERN) ?? [];
    const end = match.index + match[0].length;

    if (onHeadingLine(text, match.index)) {
      markerErrors += items.length;
      if (before) parts.push({ text: before, citations: [] });
      cursor = end;
      continue;
    }

    const spans = items.map((item) => spanOf(item, sources));
    const citations = spans.filter((span): span is SourceSpan => !!span);
    markers += citations.length;
    markerErrors += spans.length - citations.length;

    const punctuation = TRAILING_PUNCTUATION.exec(text.slice(end))?.[0] ?? '';
    parts.push({ text: before + punctuation, citations });
    cursor = end + punctuation.length;
  }

  const tail = text.slice(cursor);
  if (tail) parts.push({ text: tail, citations: [] });

  return { parts: parts.filter((part) => part.text), markers, markerErrors };
}
