import { describe, expect, it } from 'vitest';

import {
  buildPasteMarkers,
  describeWritingTrace,
  getActiveShare,
  splitDuration,
  type WritingTracePasteSpan
} from './writing-process-utils';

const SUMMARY = { pasteCount: 0, pastedChars: 0, largestPasteChars: 0, elapsedMs: 120_000, finalChars: 400 };

function paste(overrides: Partial<WritingTracePasteSpan> = {}): WritingTracePasteSpan {
  return { atMs: 60_000, chars: 100, start: 0, end: 100, overlapsMatch: false, ...overrides };
}

describe('splitDuration', () => {
  it('uses seconds under a minute', () => {
    expect(splitDuration(42_400)).toEqual({ unit: 'seconds', count: 42 });
  });

  it('uses minutes under an hour', () => {
    expect(splitDuration(5 * 60_000 + 20_000)).toEqual({ unit: 'minutes', count: 5 });
  });

  it('uses hours with one decimal', () => {
    expect(splitDuration(90 * 60_000)).toEqual({ unit: 'hours', count: 1.5 });
  });

  it('never returns a negative duration', () => {
    expect(splitDuration(-5_000)).toEqual({ unit: 'seconds', count: 0 });
  });
});

describe('describeWritingTrace', () => {
  it('says the answer was typed when nothing was pasted', () => {
    expect(describeWritingTrace(SUMMARY, [])).toEqual({ kind: 'typed' });
  });

  it('reports the pasted share of the final text and when the largest paste happened', () => {
    const summary = { ...SUMMARY, pasteCount: 2, pastedChars: 300, largestPasteChars: 200 };
    const pastes = [
      paste({ chars: 100, start: 0, end: 100 }),
      paste({ atMs: 90_000, chars: 200, start: 150, end: 350 })
    ];

    expect(describeWritingTrace(summary, pastes)).toEqual({
      kind: 'pasted',
      percent: 75,
      count: 2,
      largestChars: 200,
      beforeSubmit: { unit: 'seconds', count: 30 }
    });
  });

  it('counts overlapping pastes once in the share', () => {
    const summary = { ...SUMMARY, pasteCount: 2, pastedChars: 300, largestPasteChars: 200 };
    const pastes = [paste({ start: 0, end: 200, chars: 200 }), paste({ start: 100, end: 200, chars: 100 })];

    expect(describeWritingTrace(summary, pastes)).toMatchObject({ kind: 'pasted', percent: 50 });
  });

  it('says pasted text was removed when no paste is left in the answer', () => {
    const summary = { ...SUMMARY, pasteCount: 1, pastedChars: 80, largestPasteChars: 80 };

    expect(describeWritingTrace(summary, [paste({ start: null, end: null, chars: 80 })])).toEqual({
      kind: 'pasted_removed',
      count: 1,
      chars: 80
    });
  });
});

describe('buildPasteMarkers', () => {
  it('marks located pastes and separates those that overlap a match', () => {
    const markers = buildPasteMarkers([
      paste({ start: 0, end: 10 }),
      paste({ start: 20, end: 40, overlapsMatch: true }),
      paste({ start: null, end: null })
    ]);

    expect(markers).toEqual([
      { start: 0, end: 10, variant: 'paste' },
      { start: 20, end: 40, variant: 'paste_match' }
    ]);
  });
});

describe('getActiveShare', () => {
  it('returns the active share of the elapsed time', () => {
    expect(getActiveShare({ activeMs: 30_000, elapsedMs: 120_000 })).toBe(25);
  });

  it('returns 0 when no time elapsed', () => {
    expect(getActiveShare({ activeMs: 0, elapsedMs: 0 })).toBe(0);
  });
});
