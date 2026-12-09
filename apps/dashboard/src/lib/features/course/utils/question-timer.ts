import { clampQuestionTimeSeconds } from '@cio/utils/constants/question-time';

/**
 * Measures how long each question is on screen while the page is visible, added up across revisits.
 * `now` returns milliseconds and only has to move forward.
 */
export class QuestionTimer {
  #elapsedMs = new Map<string, number>();
  #focusedKey: string | null = null;
  #isVisible = true;
  #runningSince: number | null = null;
  #now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.#now = now;
  }

  /** Times `questionKey` from now on; null stops timing. */
  focus(questionKey: string | null) {
    if (questionKey === this.#focusedKey) return;

    this.#pause();
    this.#focusedKey = questionKey;
    this.#resume();
  }

  setVisible(isVisible: boolean) {
    if (isVisible === this.#isVisible) return;

    this.#pause();
    this.#isVisible = isVisible;
    this.#resume();
  }

  /** Milliseconds recorded per question key, including the question on screen now. */
  snapshot(): Record<string, number> {
    const elapsedMs = Object.fromEntries(this.#elapsedMs);
    if (this.#focusedKey === null || this.#runningSince === null) return elapsedMs;

    elapsedMs[this.#focusedKey] = (elapsedMs[this.#focusedKey] ?? 0) + this.#runningMs();

    return elapsedMs;
  }

  /** Whole seconds recorded for `questionKey`, capped at one hour; null when nothing was recorded. */
  secondsFor(questionKey: string): number | null {
    const elapsedMs = this.snapshot()[questionKey];
    if (elapsedMs === undefined) return null;

    return clampQuestionTimeSeconds(elapsedMs / 1000);
  }

  /** Replaces the recorded time with `elapsedMs`, ignoring anything that is not a positive number. */
  restore(elapsedMs: unknown) {
    const entries = elapsedMs && typeof elapsedMs === 'object' ? Object.entries(elapsedMs) : [];
    const validEntries = entries.filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0
    );

    this.#elapsedMs = new Map(validEntries);
    this.#resume();
  }

  reset() {
    this.restore({});
  }

  #runningMs() {
    return this.#runningSince === null ? 0 : Math.max(0, this.#now() - this.#runningSince);
  }

  #pause() {
    if (this.#focusedKey !== null && this.#runningSince !== null) {
      const totalMs = (this.#elapsedMs.get(this.#focusedKey) ?? 0) + this.#runningMs();
      this.#elapsedMs.set(this.#focusedKey, totalMs);
    }

    this.#runningSince = null;
  }

  #resume() {
    this.#runningSince = this.#focusedKey !== null && this.#isVisible ? this.#now() : null;
  }
}
