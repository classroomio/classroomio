import { describe, expect, it } from 'vitest';

import { buildTextSegments } from '@cio/ui/custom/match-highlighter/segments';
import { formatSimilarityPercent, getSimilarityBand } from '@cio/ui/custom/similarity-score-chip/similarity-band';
import { sortSourcesByShare } from '@cio/ui/custom/source-list/sort-sources';

describe('formatSimilarityPercent', () => {
  it('never rounds a partial match up to 100 percent', () => {
    expect(formatSimilarityPercent(99.5)).toBe('99%');
    expect(formatSimilarityPercent(100)).toBe('100%');
  });

  it('keeps one decimal under 10 and never shows 0 for a non-zero match', () => {
    expect(formatSimilarityPercent(4.56)).toBe('4.5%');
    expect(formatSimilarityPercent(0.01)).toBe('0.1%');
    expect(formatSimilarityPercent(0)).toBe('0%');
  });

  it('clamps out-of-range values', () => {
    expect(formatSimilarityPercent(140)).toBe('100%');
    expect(formatSimilarityPercent(-3)).toBe('0%');
  });
});

describe('getSimilarityBand', () => {
  it('groups percentages into bands', () => {
    expect(getSimilarityBand(0)).toBe('none');
    expect(getSimilarityBand(24.9)).toBe('low');
    expect(getSimilarityBand(25)).toBe('moderate');
    expect(getSimilarityBand(50)).toBe('high');
  });
});

describe('buildTextSegments', () => {
  const text = 'abcdefghij';

  it('splits the text at highlight and marker boundaries', () => {
    const segments = buildTextSegments(
      text,
      [{ id: 'h1', group: 'a', start: 2, end: 6, tone: 0 }],
      [{ start: 4, end: 8, variant: 'flag' }]
    );

    expect(segments.map((segment) => [segment.text, segment.highlight?.id ?? null, segment.markers])).toEqual([
      ['ab', null, []],
      ['cd', 'h1', []],
      ['ef', 'h1', ['flag']],
      ['gh', null, ['flag']],
      ['ij', null, []]
    ]);
    expect(segments.filter((segment) => segment.isFirstOfHighlight)).toHaveLength(1);
  });

  it('draws the active highlight where passages overlap and clamps out-of-range spans', () => {
    const segments = buildTextSegments(
      text,
      [
        { id: 'h1', group: 'a', start: 0, end: 6, tone: 0 },
        { id: 'h2', group: 'b', start: 3, end: 40, tone: 1 }
      ],
      [],
      'h2'
    );

    expect(segments.map((segment) => [segment.text, segment.highlight?.id])).toEqual([
      ['abc', 'h1'],
      ['def', 'h2'],
      ['ghij', 'h2']
    ]);
  });
});

describe('sortSourcesByShare', () => {
  it('orders by share, then matched words, with excluded sources last', () => {
    const sorted = sortSourcesByShare([
      { key: 'a', tone: 0, title: 'a', percent: 10, matchedWords: 5 },
      { key: 'b', tone: 0, title: 'b', percent: 40, matchedWords: 20, excluded: true },
      { key: 'c', tone: 0, title: 'c', percent: 10, matchedWords: 9 },
      { key: 'd', tone: 0, title: 'd', percent: 30, matchedWords: 15 }
    ]);

    expect(sorted.map((source) => source.key)).toEqual(['d', 'c', 'a', 'b']);
  });
});
