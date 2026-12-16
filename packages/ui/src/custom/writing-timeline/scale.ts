import type { WritingTimelinePoint } from './types';

export type TimelineFrame = { width: number; height: number; padding: number };

export type TimelineScale = {
  durationMs: number;
  maxChars: number;
  x: (atMs: number) => number;
  y: (chars: number) => number;
  charsAt: (atMs: number) => number;
};

/**
 * Maps time to x and character count to y inside `frame`, and reads the count at any moment by
 * interpolating between the surrounding points.
 */
export function createTimelineScale(
  points: WritingTimelinePoint[],
  frame: TimelineFrame,
  durationMs?: number
): TimelineScale {
  const sorted = [...points].sort((left, right) => left.atMs - right.atMs);
  const lastAt = sorted[sorted.length - 1]?.atMs ?? 0;
  const totalMs = Math.max(1, durationMs ?? lastAt, lastAt);
  const maxChars = Math.max(1, ...sorted.map((point) => point.chars));
  const innerWidth = frame.width - frame.padding * 2;
  const innerHeight = frame.height - frame.padding * 2;

  const x = (atMs: number) => frame.padding + (Math.min(Math.max(atMs, 0), totalMs) / totalMs) * innerWidth;
  const y = (chars: number) => frame.padding + innerHeight - (Math.max(0, chars) / maxChars) * innerHeight;

  const charsAt = (atMs: number) => {
    if (sorted.length === 0) return 0;

    const nextIndex = sorted.findIndex((point) => point.atMs >= atMs);
    if (nextIndex === -1) return sorted[sorted.length - 1].chars;
    if (nextIndex === 0) return sorted[0].chars;

    const previous = sorted[nextIndex - 1];
    const next = sorted[nextIndex];
    const span = next.atMs - previous.atMs;
    if (span === 0) return next.chars;

    return previous.chars + ((atMs - previous.atMs) / span) * (next.chars - previous.chars);
  };

  return { durationMs: totalMs, maxChars, x, y, charsAt };
}

/**
 * SVG path data for the line through `points` and for the area under it.
 */
export function buildTimelinePaths(points: WritingTimelinePoint[], scale: TimelineScale, frame: TimelineFrame) {
  const sorted = [...points].sort((left, right) => left.atMs - right.atMs);
  if (sorted.length === 0) return { line: '', area: '' };

  const coordinates = sorted.map((point) => `${scale.x(point.atMs).toFixed(1)},${scale.y(point.chars).toFixed(1)}`);
  const line = `M${coordinates.join('L')}`;
  const baseline = (frame.height - frame.padding).toFixed(1);
  const firstX = scale.x(sorted[0].atMs).toFixed(1);
  const lastX = scale.x(sorted[sorted.length - 1].atMs).toFixed(1);
  const area = `M${firstX},${baseline}L${coordinates.join('L')}L${lastX},${baseline}Z`;

  return { line, area };
}
