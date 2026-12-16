import type { MatchHighlight, TextMarker, TextMarkerVariant, TextSegment } from './types';

function clampRange(start: number, end: number, length: number): [number, number] | null {
  const from = Math.max(0, Math.min(length, start));
  const to = Math.max(0, Math.min(length, end));

  return from < to ? [from, to] : null;
}

function pickHighlight(
  covering: MatchHighlight[],
  activeId: string | null,
  activeGroup: string | null
): MatchHighlight | null {
  if (covering.length === 0) return null;

  return (
    covering.find((highlight) => highlight.id === activeId) ??
    covering.find((highlight) => highlight.group === activeGroup) ??
    covering.find((highlight) => !highlight.muted) ??
    covering[0]
  );
}

/**
 * Splits `text` into contiguous segments at every highlight and marker boundary. Each segment carries the
 * highlight drawn on it (the active one wins where passages overlap) and the markers that cover it.
 */
export function buildTextSegments(
  text: string,
  highlights: MatchHighlight[],
  markers: TextMarker[] = [],
  activeId: string | null = null,
  activeGroup: string | null = null
): TextSegment[] {
  const validHighlights = highlights.flatMap((highlight) => {
    const range = clampRange(highlight.start, highlight.end, text.length);

    return range ? [{ ...highlight, start: range[0], end: range[1] }] : [];
  });
  const validMarkers = markers.flatMap((marker) => {
    const range = clampRange(marker.start, marker.end, text.length);

    return range ? [{ ...marker, start: range[0], end: range[1] }] : [];
  });

  const boundaries = new Set<number>([0, text.length]);
  for (const range of [...validHighlights, ...validMarkers]) {
    boundaries.add(range.start);
    boundaries.add(range.end);
  }
  const points = [...boundaries].sort((left, right) => left - right);

  const seenHighlightIds = new Set<string>();
  const segments: TextSegment[] = [];

  for (let index = 0; index < points.length - 1; index++) {
    const start = points[index];
    const end = points[index + 1];
    if (start === end) continue;

    const covering = validHighlights.filter((highlight) => highlight.start <= start && highlight.end >= end);
    const highlight = pickHighlight(covering, activeId, activeGroup);
    const markerVariants = [
      ...new Set(
        validMarkers
          .filter((marker) => marker.start <= start && marker.end >= end)
          .map((marker): TextMarkerVariant => marker.variant)
      )
    ];
    const isFirstOfHighlight = highlight !== null && !seenHighlightIds.has(highlight.id);
    if (highlight) seenHighlightIds.add(highlight.id);

    segments.push({
      start,
      end,
      text: text.slice(start, end),
      highlight,
      isFirstOfHighlight,
      markers: markerVariants
    });
  }

  return segments;
}
