import type { CorpusPage, Rung } from '../corpus/types';
import { rungOf } from '../corpus/rung';
import type { SourceOutcome } from '../read/types';

export interface RungCapacity {
  pages: number;
  words: number;
}

/**
 * Why a build has nothing to teach from, so the host can offer its last resort instead of ending blank. A site that
 * refuses AI input never reaches the gate: discovery reads none of it.
 */
export type LastResortReason = 'all-sources-blocked' | 'login-only' | 'empty';

export interface GateResult {
  /** True when there is something to build at least one course from. */
  passed: boolean;
  teachablePages: number;
  words: number;
  /** How much teachable material each rung holds. */
  rungs: Record<Rung, RungCapacity>;
  reason:
    | 'enough-material'
    | 'thin-material'
    | 'too-few-pages'
    | 'too-few-words'
    | 'all-sources-blocked'
    | 'login-only';
  /** Set exactly when `passed` is false. */
  lastResort: LastResortReason | null;
}

/** A build needs a page of real content: anything less is empty, and the host's last resort takes over. */
export const GATE_DEFAULTS = { minPages: 1, minWords: 300, thinWords: 3000 };

function capacityOf(pages: CorpusPage[]): Record<Rung, RungCapacity> {
  const rungs: Record<Rung, RungCapacity> = {
    1: { pages: 0, words: 0 },
    2: { pages: 0, words: 0 },
    3: { pages: 0, words: 0 }
  };
  for (const page of pages) {
    const rung = rungs[rungOf(page)];
    rung.pages += 1;
    rung.words += page.wordCount;
  }

  return rungs;
}

/**
 * Scores how much teachable material a corpus holds on each rung, before any model call. A corpus with any real
 * content passes, and its capacity sets how many courses it supports; a site with nothing to teach or nothing it allows
 * us to read fails with the reason the host's last resort needs. Thresholds are tuned on development
 * sites only.
 */
export function usefulnessGate(pages: CorpusPage[], outcomes: SourceOutcome[], thresholds = GATE_DEFAULTS): GateResult {
  const teachable = pages.filter((page) => !page.excluded && !page.referenceOnly);
  const words = teachable.reduce((total, page) => total + page.wordCount, 0);
  const rungs = capacityOf(teachable);
  const stopped = (
    reason: Exclude<GateResult['reason'], 'enough-material' | 'thin-material'>,
    lastResort: LastResortReason
  ): GateResult => ({ passed: false, teachablePages: teachable.length, words, rungs, reason, lastResort });

  if (teachable.length === 0 && outcomes.length && outcomes.every((outcome) => outcome === 'blocked')) {
    return stopped('all-sources-blocked', 'all-sources-blocked');
  }
  if (teachable.length === 0 && outcomes.some((outcome) => outcome === 'needs-login')) {
    return stopped('login-only', 'login-only');
  }
  if (teachable.length < thresholds.minPages) return stopped('too-few-pages', 'empty');
  if (words < thresholds.minWords) return stopped('too-few-words', 'empty');

  return {
    passed: true,
    teachablePages: teachable.length,
    words,
    rungs,
    reason: words < thresholds.thinWords ? 'thin-material' : 'enough-material',
    lastResort: null
  };
}
