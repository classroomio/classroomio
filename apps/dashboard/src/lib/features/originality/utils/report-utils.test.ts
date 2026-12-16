import { describe, expect, it } from 'vitest';

import {
  buildDocumentHighlights,
  computeCategoryBreakdown,
  computeFilteredScore,
  computeReportedShares,
  countWordsInRanges,
  getDefaultFilters,
  getMatchCategory,
  getMatchLanguages,
  getSafeWebUrl,
  getWebHost,
  getWebStatusNote,
  isSpanCounted,
  type OriginalityDocumentInput,
  type OriginalityFilters,
  type OriginalityMatchInput,
  type OriginalitySpanInput
} from './report-utils';

const TEXT = 'one two three four five six seven eight nine ten';

const DOCUMENT: OriginalityDocumentInput = { id: 'doc-1', text: TEXT, wordCount: 10, excludedSpans: [] };

const ALL_FILTERS: OriginalityFilters = {
  includeQuotes: true,
  includeBibliography: true,
  minWords: 0,
  excludedSourceKeys: []
};

function span(start: number, end: number, overrides: Partial<OriginalitySpanInput> = {}): OriginalitySpanInput {
  const words = TEXT.slice(start, end).split(/\s+/).filter(Boolean).length;

  return { start, end, words, type: 'exact', quoted: false, cited: false, inBibliography: false, ...overrides };
}

describe('countWordsInRanges', () => {
  it('counts words that start inside merged ranges once', () => {
    expect(
      countWordsInRanges(TEXT, [
        [0, 13],
        [4, 18]
      ])
    ).toBe(4);
  });

  it('returns 0 without ranges', () => {
    expect(countWordsInRanges(TEXT, [])).toBe(0);
  });
});

describe('getMatchCategory', () => {
  it('separates quotation and citation', () => {
    expect(getMatchCategory({ quoted: true, cited: true })).toBe('cited_and_quoted');
    expect(getMatchCategory({ quoted: true, cited: false })).toBe('missing_citation');
    expect(getMatchCategory({ quoted: false, cited: true })).toBe('missing_quotation_marks');
    expect(getMatchCategory({ quoted: false, cited: false })).toBe('not_cited_or_quoted');
  });
});

describe('getDefaultFilters', () => {
  it('leaves out quotes and bibliography the engine already excluded', () => {
    const filters = getDefaultFilters([{ ...DOCUMENT, excludedSpans: [{ start: 0, end: 3, reason: 'quote' }] }]);

    expect(filters.includeQuotes).toBe(false);
    expect(filters.includeBibliography).toBe(true);
  });
});

describe('isSpanCounted', () => {
  it('drops excluded sources, quotes, bibliography and short passages', () => {
    expect(isSpanCounted(span(0, 13), 'a', { ...ALL_FILTERS, excludedSourceKeys: ['a'] })).toBe(false);
    expect(isSpanCounted(span(0, 13, { quoted: true }), 'a', { ...ALL_FILTERS, includeQuotes: false })).toBe(false);
    expect(
      isSpanCounted(span(0, 13, { inBibliography: true }), 'a', { ...ALL_FILTERS, includeBibliography: false })
    ).toBe(false);
    expect(isSpanCounted(span(0, 13), 'a', { ...ALL_FILTERS, minWords: 5 })).toBe(false);
    expect(isSpanCounted(span(0, 13), 'a', ALL_FILTERS)).toBe(true);
  });
});

describe('computeFilteredScore', () => {
  const matches: OriginalityMatchInput[] = [
    { id: 'a', documentId: 'doc-1', matchedWords: 3, spans: [span(0, 13)] },
    { id: 'b', documentId: 'doc-1', matchedWords: 3, spans: [span(4, 18, { quoted: true })] }
  ];

  it('counts overlapping passages once in the overall score', () => {
    const score = computeFilteredScore([DOCUMENT], matches, ALL_FILTERS);

    expect(score.overallPercent).toBe(40);
    expect(score.percentBySource).toEqual({ a: 30, b: 30 });
  });

  it('recomputes the score when quotes are left out', () => {
    const score = computeFilteredScore([DOCUMENT], matches, { ...ALL_FILTERS, includeQuotes: false });

    expect(score.overallPercent).toBe(30);
    expect(score.wordsBySource.b).toBe(0);
  });

  it('returns 0 for an empty document', () => {
    const score = computeFilteredScore([{ ...DOCUMENT, text: '' }], matches, ALL_FILTERS);

    expect(score.overallPercent).toBe(0);
  });

  it('keeps reworded passages out of similarity and counts them only where no other passage covers them', () => {
    const withReworded: OriginalityMatchInput[] = [
      { id: 'a', documentId: 'doc-1', matchedWords: 3, spans: [span(0, 13)] },
      { id: 'c', documentId: 'doc-1', matchedWords: 4, spans: [span(8, 27, { type: 'paraphrase' })] }
    ];

    const score = computeFilteredScore([DOCUMENT], withReworded, ALL_FILTERS);

    expect(score.overallPercent).toBe(30);
    expect(score.paraphrasePercent).toBe(30);
    expect(score.percentBySource.c).toBe(40);
  });
});

describe('getMatchLanguages', () => {
  it('returns null for a same-language match', () => {
    expect(getMatchLanguages({ crossLanguage: false, sourceLanguage: 'fr' }, 'en')).toBeNull();
  });

  it('returns upper-case codes for a translated match', () => {
    expect(getMatchLanguages({ crossLanguage: true, sourceLanguage: 'fr' }, 'en')).toEqual({
      source: 'FR',
      target: 'EN'
    });
  });

  it('marks unknown languages', () => {
    expect(getMatchLanguages({ crossLanguage: true, sourceLanguage: null }, null)).toEqual({
      source: '?',
      target: '?'
    });
  });
});

describe('getSafeWebUrl', () => {
  it('accepts http and https addresses', () => {
    expect(getSafeWebUrl('https://www.example.com/page')?.href).toBe('https://www.example.com/page');
    expect(getSafeWebUrl('http://example.com')?.hostname).toBe('example.com');
  });

  it('rejects other protocols and invalid values', () => {
    expect(getSafeWebUrl('javascript:alert(1)')).toBeNull();
    expect(getSafeWebUrl('data:text/html,hi')).toBeNull();
    expect(getSafeWebUrl('not a url')).toBeNull();
    expect(getSafeWebUrl(null)).toBeNull();
  });
});

describe('getWebHost', () => {
  it('drops a leading www', () => {
    expect(getWebHost(new URL('https://www.example.com/a'))).toBe('example.com');
    expect(getWebHost(new URL('https://docs.example.com/a'))).toBe('docs.example.com');
  });
});

describe('getWebStatusNote', () => {
  it('returns skipped or failed web searches', () => {
    expect(getWebStatusNote('unavailable')).toBe('unavailable');
    expect(getWebStatusNote('error')).toBe('error');
    expect(getWebStatusNote('insufficient_credits')).toBe('insufficient_credits');
  });

  it('returns null when web search ran or was not requested', () => {
    expect(getWebStatusNote('completed')).toBeNull();
    expect(getWebStatusNote(null)).toBeNull();
  });
});

describe('computeReportedShares', () => {
  it('caps a share at 100 percent', () => {
    const shares = computeReportedShares([DOCUMENT], [{ id: 'a', documentId: 'doc-1', matchedWords: 40, spans: [] }]);

    expect(shares.a).toBe(100);
  });
});

describe('computeCategoryBreakdown', () => {
  it('sums words per category and skips excluded sources', () => {
    const matches: OriginalityMatchInput[] = [
      {
        id: 'a',
        documentId: 'doc-1',
        matchedWords: 3,
        spans: [span(0, 13), span(14, 23, { quoted: true, cited: true })]
      },
      { id: 'b', documentId: 'doc-1', matchedWords: 2, spans: [span(24, 33)] }
    ];

    const breakdown = computeCategoryBreakdown(matches, { ...ALL_FILTERS, excludedSourceKeys: ['b'] });

    expect(breakdown).toEqual({
      not_cited_or_quoted: 3,
      missing_quotation_marks: 0,
      missing_citation: 0,
      cited_and_quoted: 2
    });
  });
});

describe('buildDocumentHighlights', () => {
  it('mutes passages the filters leave out', () => {
    const matches: OriginalityMatchInput[] = [
      { id: 'a', documentId: 'doc-1', matchedWords: 3, spans: [span(0, 13), span(14, 23, { quoted: true })] },
      { id: 'c', documentId: 'doc-2', matchedWords: 1, spans: [span(0, 3)] }
    ];

    const highlights = buildDocumentHighlights('doc-1', matches, { a: 2 }, { ...ALL_FILTERS, includeQuotes: false });

    expect(highlights.map((highlight) => [highlight.id, highlight.tone, highlight.muted])).toEqual([
      ['a-0', 2, false],
      ['a-1', 2, true]
    ]);
  });
});
