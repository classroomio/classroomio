import type { MatchHighlight, TextMarker } from '@cio/ui/custom/match-highlighter';
import type { TIntegrityCheckStatus } from '@cio/utils/validation/integrity';

export type OriginalitySpanInput = {
  start: number;
  end: number;
  words: number;
  type: string;
  quoted: boolean;
  cited: boolean;
  inBibliography: boolean;
};

export type OriginalityMatchInput = {
  id: string;
  documentId: string;
  matchedWords: number;
  spans: OriginalitySpanInput[];
};

export type OriginalityDocumentInput = {
  id: string;
  text: string;
  wordCount: number;
  excludedSpans: Array<{ start: number; end: number; reason: string }>;
};

export type OriginalityFilters = {
  includeQuotes: boolean;
  includeBibliography: boolean;
  /** Passages shorter than this many words leave the score; 0 keeps every passage. */
  minWords: number;
  excludedSourceKeys: string[];
};

export type MatchCategory = 'not_cited_or_quoted' | 'missing_quotation_marks' | 'missing_citation' | 'cited_and_quoted';

export const MATCH_CATEGORIES: MatchCategory[] = [
  'not_cited_or_quoted',
  'missing_quotation_marks',
  'missing_citation',
  'cited_and_quoted'
];

export const MIN_WORD_FILTER_OPTIONS = [0, 10, 15, 25, 50] as const;

const WORD_PATTERN = /\S+/g;

export function isCheckInFlight(status: string): boolean {
  return status === 'queued' || status === 'processing';
}

export function toCheckStatus(status: string): TIntegrityCheckStatus {
  if (status === 'queued' || status === 'processing' || status === 'completed' || status === 'failed') return status;

  return 'skipped';
}

/**
 * Filters that reproduce the report as the engine scored it: quotes and bibliography count only when the
 * engine did not already exclude them.
 */
export function getDefaultFilters(documents: OriginalityDocumentInput[]): OriginalityFilters {
  const excludedReasons = new Set(documents.flatMap((document) => document.excludedSpans.map((span) => span.reason)));

  return {
    includeQuotes: !excludedReasons.has('quote'),
    includeBibliography: !excludedReasons.has('bibliography'),
    minWords: 0,
    excludedSourceKeys: []
  };
}

export function areFiltersEqual(left: OriginalityFilters, right: OriginalityFilters): boolean {
  return (
    left.includeQuotes === right.includeQuotes &&
    left.includeBibliography === right.includeBibliography &&
    left.minWords === right.minWords &&
    left.excludedSourceKeys.length === right.excludedSourceKeys.length &&
    left.excludedSourceKeys.every((key) => right.excludedSourceKeys.includes(key))
  );
}

/**
 * Whether a passage counts toward the score under the viewer's filters.
 */
export function isSpanCounted(span: OriginalitySpanInput, sourceKey: string, filters: OriginalityFilters): boolean {
  if (filters.excludedSourceKeys.includes(sourceKey)) return false;
  if (span.quoted && !filters.includeQuotes) return false;
  if (span.inBibliography && !filters.includeBibliography) return false;

  return span.words >= filters.minWords;
}

/**
 * Whether a passage counts toward similarity. Reworded passages are reported on their own and never add to it.
 */
export function isSimilaritySpan(span: Pick<OriginalitySpanInput, 'type'>): boolean {
  return span.type !== 'paraphrase';
}

export function getMatchCategory(span: Pick<OriginalitySpanInput, 'quoted' | 'cited'>): MatchCategory {
  if (span.quoted && span.cited) return 'cited_and_quoted';
  if (span.quoted) return 'missing_citation';
  if (span.cited) return 'missing_quotation_marks';

  return 'not_cited_or_quoted';
}

function mergeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...ranges].sort((left, right) => left[0] - right[0]);
  const merged: Array<[number, number]> = [];

  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
      continue;
    }

    merged.push([start, end]);
  }

  return merged;
}

/**
 * Number of words of `text` that start inside one of `ranges`.
 */
export function countWordsInRanges(text: string, ranges: Array<[number, number]>): number {
  const merged = mergeRanges(ranges);
  if (merged.length === 0) return 0;

  let count = 0;
  let rangeIndex = 0;

  for (const word of text.matchAll(WORD_PATTERN)) {
    const position = word.index ?? 0;
    while (rangeIndex < merged.length && merged[rangeIndex][1] <= position) rangeIndex++;
    if (rangeIndex >= merged.length) break;
    if (position >= merged[rangeIndex][0]) count++;
  }

  return count;
}

export function countWords(text: string): number {
  return text.match(WORD_PATTERN)?.length ?? 0;
}

function roundPercent(value: number): number {
  return Math.round(value * 10) / 10;
}

export type FilteredScore = {
  overallPercent: number;
  paraphrasePercent: number;
  percentBySource: Record<string, number>;
  wordsBySource: Record<string, number>;
};

/**
 * Recomputes the overall and per-source similarity from the stored passages under `filters`. Overlapping
 * passages from different sources count once toward the overall score. Reworded passages count toward
 * `paraphrasePercent` only, and only where no identical or near-identical passage already covers them.
 */
export function computeFilteredScore(
  documents: OriginalityDocumentInput[],
  matches: OriginalityMatchInput[],
  filters: OriginalityFilters
): FilteredScore {
  const totalWords = documents.reduce((sum, document) => sum + countWords(document.text), 0);
  const textById = new Map(documents.map((document) => [document.id, document.text]));
  const percentBySource: Record<string, number> = {};
  const wordsBySource: Record<string, number> = {};
  const coveredByDocument = new Map<string, Array<[number, number]>>();
  const rewordedByDocument = new Map<string, Array<[number, number]>>();

  for (const match of matches) {
    const text = textById.get(match.documentId) ?? '';
    const countedSpans = match.spans.filter((span) => isSpanCounted(span, match.id, filters));
    const ranges = countedSpans.map((span): [number, number] => [span.start, span.end]);
    const similarityRanges = countedSpans
      .filter((span) => isSimilaritySpan(span))
      .map((span): [number, number] => [span.start, span.end]);
    const rewordedRanges = countedSpans
      .filter((span) => !isSimilaritySpan(span))
      .map((span): [number, number] => [span.start, span.end]);
    const words = countWordsInRanges(text, ranges);

    wordsBySource[match.id] = words;
    percentBySource[match.id] = totalWords === 0 ? 0 : roundPercent((words / totalWords) * 100);
    coveredByDocument.set(match.documentId, [...(coveredByDocument.get(match.documentId) ?? []), ...similarityRanges]);
    rewordedByDocument.set(match.documentId, [...(rewordedByDocument.get(match.documentId) ?? []), ...rewordedRanges]);
  }

  const coveredWords = documents.reduce(
    (sum, document) => sum + countWordsInRanges(document.text, coveredByDocument.get(document.id) ?? []),
    0
  );
  const rewordedWords = documents.reduce((sum, document) => {
    const covered = coveredByDocument.get(document.id) ?? [];
    const reworded = rewordedByDocument.get(document.id) ?? [];
    const allWords = countWordsInRanges(document.text, [...covered, ...reworded]);

    return sum + allWords - countWordsInRanges(document.text, covered);
  }, 0);

  return {
    overallPercent: totalWords === 0 ? 0 : roundPercent((coveredWords / totalWords) * 100),
    paraphrasePercent: totalWords === 0 ? 0 : roundPercent((rewordedWords / totalWords) * 100),
    percentBySource,
    wordsBySource
  };
}

/**
 * Share of the checked text each source matches as the engine scored it, keyed by match id.
 */
export function computeReportedShares(
  documents: OriginalityDocumentInput[],
  matches: OriginalityMatchInput[]
): Record<string, number> {
  const totalWords = documents.reduce((sum, document) => sum + document.wordCount, 0);

  return Object.fromEntries(
    matches.map((match) => [
      match.id,
      totalWords === 0 ? 0 : roundPercent(Math.min(100, (match.matchedWords / totalWords) * 100))
    ])
  );
}

export type CategoryBreakdown = Record<MatchCategory, number>;

/**
 * Words per citation category across the passages of sources that are not excluded.
 */
export function computeCategoryBreakdown(
  matches: OriginalityMatchInput[],
  filters: OriginalityFilters
): CategoryBreakdown {
  const breakdown: CategoryBreakdown = {
    not_cited_or_quoted: 0,
    missing_quotation_marks: 0,
    missing_citation: 0,
    cited_and_quoted: 0
  };

  for (const match of matches) {
    if (filters.excludedSourceKeys.includes(match.id)) continue;

    for (const span of match.spans) {
      breakdown[getMatchCategory(span)] += span.words;
    }
  }

  return breakdown;
}

export function getHighlightId(matchId: string, spanIndex: number): string {
  return `${matchId}-${spanIndex}`;
}

/**
 * Highlights of one checked document: every passage of every match, muted when the filters leave it out.
 */
export function buildDocumentHighlights(
  documentId: string,
  matches: OriginalityMatchInput[],
  toneByMatchId: Record<string, number>,
  filters: OriginalityFilters
): MatchHighlight[] {
  return matches
    .filter((match) => match.documentId === documentId)
    .flatMap((match) =>
      match.spans.map((span, index) => ({
        id: getHighlightId(match.id, index),
        group: match.id,
        start: span.start,
        end: span.end,
        tone: toneByMatchId[match.id] ?? 0,
        muted: !isSpanCounted(span, match.id, filters)
      }))
    );
}

export type FlagKind = 'hiddenCharacters' | 'homoglyphs' | 'spacing';

export const FLAG_KINDS: FlagKind[] = ['hiddenCharacters', 'homoglyphs', 'spacing'];

type FlagsInput = Record<FlagKind, { count: number; positions: Array<{ start: number; end: number }> }>;

/**
 * Text markers for the engine-excluded passages and, when `visibleFlags` names them, the flagged characters.
 */
export function buildDocumentMarkers(
  document: OriginalityDocumentInput & { flags: FlagsInput | null },
  visibleFlags: FlagKind[]
): TextMarker[] {
  const excluded = document.excludedSpans.map(
    (span): TextMarker => ({ start: span.start, end: span.end, variant: 'excluded' })
  );
  const flags = document.flags
    ? visibleFlags.flatMap((kind) =>
        (document.flags?.[kind].positions ?? []).map(
          (position): TextMarker => ({ start: position.start, end: position.end, variant: 'flag' })
        )
      )
    : [];

  return [...excluded, ...flags];
}

export function sumFlagCounts(flags: FlagsInput | null | undefined): Record<FlagKind, number> {
  return {
    hiddenCharacters: flags?.hiddenCharacters.count ?? 0,
    homoglyphs: flags?.homoglyphs.count ?? 0,
    spacing: flags?.spacing.count ?? 0
  };
}

export type MatchLanguages = { source: string; target: string };

/**
 * Source and checked-text languages of a passage matched across languages, as upper-case codes, or null
 * when both texts are in the same language.
 */
export function getMatchLanguages(
  match: { crossLanguage: boolean; sourceLanguage: string | null },
  documentLanguage: string | null
): MatchLanguages | null {
  if (!match.crossLanguage) return null;

  const unknown = '?';
  const source = match.sourceLanguage?.trim().toUpperCase() || unknown;
  const target = documentLanguage?.trim().toUpperCase() || unknown;

  return { source, target };
}

/**
 * The URL of a matched web page when it is a plain http or https address, otherwise null.
 */
export function getSafeWebUrl(url: string | null | undefined): URL | null {
  if (!url) return null;

  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') return null;

    return parsedUrl;
  } catch {
    return null;
  }
}

export function getWebHost(url: URL): string {
  return url.hostname.replace(/^www\./, '');
}

export const WEB_STATUS_NOTES = ['unavailable', 'error', 'insufficient_credits'] as const;
export type WebStatusNote = (typeof WEB_STATUS_NOTES)[number];

/**
 * The web search outcome worth telling the grader about: skipped or failed searches. Null when web search
 * ran, was off, or was not requested.
 */
export function getWebStatusNote(webStatus: string | null | undefined): WebStatusNote | null {
  return WEB_STATUS_NOTES.find((status) => status === webStatus) ?? null;
}
