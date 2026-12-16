export type HighlightToneClasses = { fill: string; active: string; swatch: string; muted: string };

export const HIGHLIGHT_TONES: HighlightToneClasses[] = [
  {
    fill: 'ui:bg-sky-100 ui:dark:bg-sky-900/50',
    active: 'ui:bg-sky-200 ui:dark:bg-sky-800',
    swatch: 'ui:bg-sky-400',
    muted: 'ui:decoration-sky-400'
  },
  {
    fill: 'ui:bg-violet-100 ui:dark:bg-violet-900/50',
    active: 'ui:bg-violet-200 ui:dark:bg-violet-800',
    swatch: 'ui:bg-violet-400',
    muted: 'ui:decoration-violet-400'
  },
  {
    fill: 'ui:bg-emerald-100 ui:dark:bg-emerald-900/50',
    active: 'ui:bg-emerald-200 ui:dark:bg-emerald-800',
    swatch: 'ui:bg-emerald-400',
    muted: 'ui:decoration-emerald-400'
  },
  {
    fill: 'ui:bg-amber-100 ui:dark:bg-amber-900/50',
    active: 'ui:bg-amber-200 ui:dark:bg-amber-800',
    swatch: 'ui:bg-amber-400',
    muted: 'ui:decoration-amber-400'
  },
  {
    fill: 'ui:bg-rose-100 ui:dark:bg-rose-900/50',
    active: 'ui:bg-rose-200 ui:dark:bg-rose-800',
    swatch: 'ui:bg-rose-400',
    muted: 'ui:decoration-rose-400'
  },
  {
    fill: 'ui:bg-teal-100 ui:dark:bg-teal-900/50',
    active: 'ui:bg-teal-200 ui:dark:bg-teal-800',
    swatch: 'ui:bg-teal-400',
    muted: 'ui:decoration-teal-400'
  },
  {
    fill: 'ui:bg-fuchsia-100 ui:dark:bg-fuchsia-900/50',
    active: 'ui:bg-fuchsia-200 ui:dark:bg-fuchsia-800',
    swatch: 'ui:bg-fuchsia-400',
    muted: 'ui:decoration-fuchsia-400'
  },
  {
    fill: 'ui:bg-orange-100 ui:dark:bg-orange-900/50',
    active: 'ui:bg-orange-200 ui:dark:bg-orange-800',
    swatch: 'ui:bg-orange-400',
    muted: 'ui:decoration-orange-400'
  }
];

/**
 * Classes of the highlight tone at `index`, cycling through the palette.
 */
export function getHighlightTone(index: number): HighlightToneClasses {
  const safeIndex = ((Math.trunc(index) % HIGHLIGHT_TONES.length) + HIGHLIGHT_TONES.length) % HIGHLIGHT_TONES.length;

  return HIGHLIGHT_TONES[safeIndex];
}
