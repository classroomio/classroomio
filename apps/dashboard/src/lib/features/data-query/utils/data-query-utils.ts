import { DATA_QUERY_ERROR_CODES, type DataQueryErrorCode } from '@cio/utils/constants/data-query';
import { CIOQL_FUNCTIONS, isCioqlFunction, KEYWORDS } from '@cio/utils/query-language';
import type { CompletionContext, CompletionItem, DataQueryDataset, DataQueryError, HighlightSegment } from './types';

export const DATA_QUERY_DOCS_URL = 'https://classroomio.com/docs/api/data-query';

const WORD_START = /[A-Za-z_]/;
const WORD_PART = /[A-Za-z0-9_]/;
const DIGIT = /[0-9]/;

function readWord(text: string, from: number): number {
  let end = from;
  while (end < text.length && WORD_PART.test(text[end]!)) end++;
  return end;
}

function nextNonSpace(text: string, from: number): string | undefined {
  let at = from;
  while (at < text.length && /\s/.test(text[at]!)) at++;
  return text[at];
}

/** Splits a query into coloured runs. Unlike the parser it never throws, so a half-typed query still highlights. */
export function highlightQuery(text: string): HighlightSegment[] {
  const segments: HighlightSegment[] = [];
  const push = (kind: HighlightSegment['kind'], value: string) => {
    const last = segments[segments.length - 1];
    if (last && last.kind === kind && kind === 'plain') last.text += value;
    else segments.push({ kind, text: value });
  };

  let at = 0;
  while (at < text.length) {
    const char = text[at]!;

    if (char === "'") {
      let end = at + 1;
      while (end < text.length) {
        if (text[end] === "'" && text[end + 1] === "'") end += 2;
        else if (text[end] === "'") {
          end++;
          break;
        } else end++;
      }
      push('string', text.slice(at, end));
      at = end;
      continue;
    }

    if (WORD_START.test(char)) {
      const end = readWord(text, at);
      const word = text.slice(at, end);
      if (KEYWORDS.has(word.toUpperCase())) push('keyword', word);
      else if (isCioqlFunction(word.toLowerCase()) && nextNonSpace(text, end) === '(') push('function', word);
      else push('plain', word);
      at = end;
      continue;
    }

    if (DIGIT.test(char)) {
      let end = at + 1;
      while (end < text.length && /[0-9.]/.test(text[end]!)) end++;
      push('number', text.slice(at, end));
      at = end;
      continue;
    }

    push('plain', char);
    at++;
  }

  return segments;
}

function isInsideString(text: string, caret: number): boolean {
  let open = false;
  for (let at = 0; at < caret; at++) {
    if (text[at] === "'") open = !open;
  }
  return open;
}

/** The word being typed at the caret, and the alias before it when it follows a dot. */
export function getCompletionContext(text: string, caret: number): CompletionContext | null {
  if (isInsideString(text, caret)) return null;

  let from = caret;
  while (from > 0 && WORD_PART.test(text[from - 1]!)) from--;
  if (from < caret && !WORD_START.test(text[from]!)) return null;

  let qualifier: string | null = null;
  if (text[from - 1] === '.') {
    let qualifierStart = from - 1;
    while (qualifierStart > 0 && WORD_PART.test(text[qualifierStart - 1]!)) qualifierStart--;
    qualifier = text.slice(qualifierStart, from - 1).toLowerCase() || null;
    if (!qualifier) return null;
  }

  return { from, to: readWord(text, caret), prefix: text.slice(from, caret), qualifier };
}

/** Maps each dataset name and alias in FROM and JOIN clauses to its dataset. */
export function getQueryAliases(text: string): Map<string, string> {
  const aliases = new Map<string, string>();
  const pattern = /\b(?:FROM|JOIN)\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]*))?/gi;

  for (const match of text.matchAll(pattern)) {
    const dataset = match[1]!.toLowerCase();
    aliases.set(dataset, dataset);
    const alias = match[2]?.toLowerCase();
    if (alias && !KEYWORDS.has(alias.toUpperCase())) aliases.set(alias, dataset);
  }

  return aliases;
}

function previousWord(text: string, from: number): string {
  const before = text.slice(0, from).trimEnd();
  const match = before.match(/([A-Za-z_][A-Za-z0-9_]*)$/);
  return match ? match[1]!.toUpperCase() : '';
}

/** Catalog names, functions and keywords that start with the word at the caret. */
export function getCompletions(
  datasets: DataQueryDataset[],
  text: string,
  caret: number,
  limit = 8
): { context: CompletionContext; items: CompletionItem[] } | null {
  const context = getCompletionContext(text, caret);
  if (!context) return null;

  const prefix = context.prefix.toLowerCase();
  const byName = new Map(datasets.map((dataset) => [dataset.name, dataset]));
  const columnItems = (dataset: DataQueryDataset): CompletionItem[] =>
    dataset.columns.map((column) => ({
      label: column.name,
      kind: 'column',
      detail: column.type,
      pii: column.class === 'pii'
    }));

  let candidates: CompletionItem[];
  if (context.qualifier) {
    const dataset = byName.get(getQueryAliases(text).get(context.qualifier) ?? context.qualifier);
    candidates = dataset ? columnItems(dataset) : [];
  } else {
    if (!prefix) return null;
    const datasetItems: CompletionItem[] = datasets.map((dataset) => ({ label: dataset.name, kind: 'dataset' }));
    const previous = previousWord(text, context.from);

    if (previous === 'FROM' || previous === 'JOIN') {
      candidates = datasetItems;
    } else {
      const used = new Set(getQueryAliases(text).values());
      const columns = datasets.filter((dataset) => used.has(dataset.name)).flatMap(columnItems);
      const functions: CompletionItem[] = Object.keys(CIOQL_FUNCTIONS).map((name) => ({
        label: name,
        kind: 'function'
      }));
      const keywords: CompletionItem[] = [...KEYWORDS].map((keyword) => ({ label: keyword, kind: 'keyword' }));
      candidates = [...columns, ...datasetItems, ...functions, ...keywords];
    }
  }

  const seen = new Set<string>();
  const items = candidates.filter((item) => {
    const label = item.label.toLowerCase();
    if (!label.startsWith(prefix) || label === prefix || seen.has(label)) return false;
    seen.add(label);
    return true;
  });

  return items.length ? { context, items: items.slice(0, limit) } : null;
}

/** Replaces the word at the caret with a completion. Functions get their opening bracket. */
export function applyCompletion(
  text: string,
  context: CompletionContext,
  item: CompletionItem
): { text: string; caret: number } {
  const insert = item.kind === 'function' ? `${item.label}(` : item.label;
  const before = text.slice(0, context.from);
  const after = text.slice(context.to);
  return { text: before + insert + after, caret: context.from + insert.length };
}

/** Inserts text at the selection, as clicking a schema column does. */
export function insertAtSelection(
  text: string,
  start: number,
  end: number,
  insert: string
): { text: string; caret: number } {
  return { text: text.slice(0, start) + insert + text.slice(end), caret: start + insert.length };
}

/** The character offset of a 1-based line and column, clamped to the text. */
export function offsetAt(text: string, line: number, column: number): number {
  let offset = 0;
  for (let current = 1; current < line; current++) {
    const newline = text.indexOf('\n', offset);
    if (newline === -1) return text.length;
    offset = newline + 1;
  }
  return Math.min(offset + Math.max(column - 1, 0), text.length);
}

/**
 * Replaces the name an error points at with one of its suggestions. For `e.completion_date` the error points at `e`,
 * so an unknown column replaces the part after the dot and anything else replaces the first name.
 */
export function applySuggestion(text: string, error: DataQueryError, suggestion: string): string | null {
  if (error.line === undefined || error.column === undefined) return null;

  const start = offsetAt(text, error.line, error.column);
  if (!WORD_START.test(text[start] ?? '')) return null;

  const firstEnd = readWord(text, start);
  if (error.code === 'QUERY_UNKNOWN_COLUMN' && text[firstEnd] === '.' && WORD_START.test(text[firstEnd + 1] ?? '')) {
    const secondEnd = readWord(text, firstEnd + 1);
    return text.slice(0, firstEnd + 1) + suggestion + text.slice(secondEnd);
  }

  return text.slice(0, start) + suggestion + text.slice(firstEnd);
}

/** Reads a typed data query error from a failed response body, or null when it is some other error. */
export function toDataQueryError(raw: unknown, fallbackMessage: string): DataQueryError | null {
  if (!raw || typeof raw !== 'object') return null;

  const body = raw as Record<string, unknown>;
  if (typeof body.code !== 'string' || !DATA_QUERY_ERROR_CODES.includes(body.code as DataQueryErrorCode)) return null;

  const numberOrUndefined = (value: unknown) => (typeof value === 'number' ? value : undefined);
  const stringsOrUndefined = (value: unknown) =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : undefined;

  return {
    code: body.code as DataQueryErrorCode,
    message: typeof body.error === 'string' ? body.error : fallbackMessage,
    line: numberOrUndefined(body.line),
    column: numberOrUndefined(body.column),
    expected: stringsOrUndefined(body.expected),
    suggestions: stringsOrUndefined(body.suggestions),
    retryAfterSeconds: numberOrUndefined(body.retryAfterSeconds)
  };
}

/** Text for one result cell: empty for null, JSON for objects such as intervals. */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function isNumericType(type: string): boolean {
  return type === 'integer' || type === 'numeric';
}

export function formatDuration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function getExportFileName(date = new Date()): string {
  return `data-export-${date.toISOString().slice(0, 10)}.csv`;
}

/** Keeps datasets whose name or any column name contains the search text. */
export function filterDatasets(datasets: DataQueryDataset[], search: string): DataQueryDataset[] {
  const needle = search.trim().toLowerCase();
  if (!needle) return datasets;
  return datasets.filter(
    (dataset) => dataset.name.includes(needle) || dataset.columns.some((column) => column.name.includes(needle))
  );
}
