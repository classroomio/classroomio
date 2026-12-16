import type { TextMarker } from '@cio/ui/custom/match-highlighter';
import type { TWritingTraceSummary } from '@cio/utils/validation/integrity';

export type WritingTracePasteSpan = {
  atMs: number;
  chars: number;
  start: number | null;
  end: number | null;
  overlapsMatch: boolean;
};

export type DurationUnit = 'seconds' | 'minutes' | 'hours';
export type DurationParts = { unit: DurationUnit; count: number };

export type WritingTraceSentence =
  | { kind: 'typed' }
  | { kind: 'pasted'; percent: number; count: number; largestChars: number; beforeSubmit: DurationParts }
  | { kind: 'pasted_removed'; count: number; chars: number };

/**
 * A duration in the largest unit that keeps it readable: seconds under a minute, minutes under an hour,
 * then hours with one decimal.
 */
export function splitDuration(milliseconds: number): DurationParts {
  const safeMilliseconds = Math.max(0, milliseconds);
  const seconds = Math.round(safeMilliseconds / 1_000);
  if (seconds < 60) return { unit: 'seconds', count: seconds };

  const minutes = Math.round(safeMilliseconds / 60_000);
  if (minutes < 60) return { unit: 'minutes', count: minutes };

  return { unit: 'hours', count: Math.round(safeMilliseconds / 360_000) / 10 };
}

function isLocated(paste: WritingTracePasteSpan): paste is WritingTracePasteSpan & { start: number; end: number } {
  return paste.start !== null && paste.end !== null && paste.end > paste.start;
}

function countCoveredCharacters(ranges: Array<[number, number]>): number {
  const sorted = [...ranges].sort((left, right) => left[0] - right[0]);
  let covered = 0;
  let reachedUntil = -1;

  for (const [start, end] of sorted) {
    const from = Math.max(start, reachedUntil);
    if (end > from) covered += end - from;
    reachedUntil = Math.max(reachedUntil, end);
  }

  return covered;
}

/**
 * The plain-fact sentence that leads a writing-process summary: how much of the final text arrived by
 * pasting and when the largest paste happened, or that everything was typed.
 */
export function describeWritingTrace(
  summary: Pick<TWritingTraceSummary, 'pasteCount' | 'pastedChars' | 'largestPasteChars' | 'elapsedMs' | 'finalChars'>,
  pasteSpans: WritingTracePasteSpan[]
): WritingTraceSentence {
  if (summary.pasteCount === 0) return { kind: 'typed' };

  const located = pasteSpans.filter(isLocated);
  if (located.length === 0) return { kind: 'pasted_removed', count: summary.pasteCount, chars: summary.pastedChars };

  const locatedChars = countCoveredCharacters(located.map((paste): [number, number] => [paste.start, paste.end]));
  const percent = summary.finalChars === 0 ? 0 : Math.min(100, Math.round((locatedChars / summary.finalChars) * 100));
  const largest = pasteSpans.reduce((current, paste) => (paste.chars > current.chars ? paste : current), pasteSpans[0]);
  const beforeSubmit = splitDuration(summary.elapsedMs - largest.atMs);

  return {
    kind: 'pasted',
    percent,
    count: summary.pasteCount,
    largestChars: Math.max(largest.chars, summary.largestPasteChars),
    beforeSubmit
  };
}

/**
 * Markers for the pasted passages still found in the checked text; a paste that overlaps a match gets its own
 * variant.
 */
export function buildPasteMarkers(pasteSpans: WritingTracePasteSpan[]): TextMarker[] {
  return pasteSpans.filter(isLocated).map(
    (paste): TextMarker => ({
      start: paste.start,
      end: paste.end,
      variant: paste.overlapsMatch ? 'paste_match' : 'paste'
    })
  );
}

/**
 * Share of the time between the first edit and submitting that the student spent writing, 0 to 100.
 */
export function getActiveShare(summary: Pick<TWritingTraceSummary, 'activeMs' | 'elapsedMs'>): number {
  if (summary.elapsedMs === 0) return 0;

  return Math.min(100, Math.round((summary.activeMs / summary.elapsedMs) * 100));
}
