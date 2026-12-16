export type SimilarityBand = 'none' | 'low' | 'moderate' | 'high';

export type SimilarityCheckStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'skipped';

/**
 * Groups a similarity percentage into a display band: 0, under 25, under 50, or 50 and above.
 */
export function getSimilarityBand(percent: number): SimilarityBand {
  if (percent <= 0) return 'none';
  if (percent < 25) return 'low';
  if (percent < 50) return 'moderate';

  return 'high';
}

const SMALLEST_SHOWN_PERCENT = 0.1;

/**
 * Formats a similarity percentage for display: whole numbers from 10 up, one decimal below 10.
 * Rounds down so a partial match never reads as 100%, and a non-zero match never reads as 0%.
 */
export function formatSimilarityPercent(percent: number): string {
  const clamped = Math.max(0, Math.min(100, percent));
  const truncated = clamped >= 10 ? Math.floor(clamped) : Math.floor(clamped * 10) / 10;
  const shown = clamped > 0 && truncated === 0 ? SMALLEST_SHOWN_PERCENT : truncated;

  return `${shown}%`;
}

export const SIMILARITY_BAND_CLASSES: Record<SimilarityBand, { chip: string; ring: string; track: string }> = {
  none: {
    chip: 'ui:border-border ui:bg-muted/60 ui:text-muted-foreground',
    ring: 'ui:text-muted-foreground/60',
    track: 'ui:text-muted-foreground/20'
  },
  low: {
    chip: 'ui:border-sky-200 ui:bg-sky-50 ui:text-sky-800 ui:dark:border-sky-900 ui:dark:bg-sky-950/60 ui:dark:text-sky-200',
    ring: 'ui:text-sky-500',
    track: 'ui:text-sky-200 ui:dark:text-sky-900'
  },
  moderate: {
    chip: 'ui:border-amber-200 ui:bg-amber-50 ui:text-amber-900 ui:dark:border-amber-900 ui:dark:bg-amber-950/60 ui:dark:text-amber-200',
    ring: 'ui:text-amber-500',
    track: 'ui:text-amber-200 ui:dark:text-amber-900'
  },
  high: {
    chip: 'ui:border-rose-200 ui:bg-rose-50 ui:text-rose-800 ui:dark:border-rose-900 ui:dark:bg-rose-950/60 ui:dark:text-rose-200',
    ring: 'ui:text-rose-500',
    track: 'ui:text-rose-200 ui:dark:text-rose-900'
  }
};
