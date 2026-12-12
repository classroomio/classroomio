export const IMAGE_RETRY_DELAYS_MS = [1000, 2000, 4000] as const;

/**
 * Reloads an `<img>` that failed to load: up to three more tries after 1s, 2s and 4s, and one more
 * try whenever the browser reports it is back online. Create it while a component initialises,
 * wrap the `<img>` in `{#key retry.reloadKey}`, and pass `onerror`/`onload` through.
 */
export class ImageRetry {
  reloadKey = $state(0);
  exhausted = $state(false);

  #failures = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly #getSrc: () => string | undefined;

  constructor(getSrc: () => string | undefined) {
    this.#getSrc = getSrc;

    $effect(() => {
      this.#getSrc();
      this.#reset();

      return () => this.#clearTimer();
    });

    $effect(() => {
      const retryOnline = () => {
        if (!this.exhausted) return;

        this.#reset();
        this.reloadKey += 1;
      };
      window.addEventListener('online', retryOnline);

      return () => window.removeEventListener('online', retryOnline);
    });
  }

  handleLoad = () => {
    this.#failures = 0;
    this.exhausted = false;
  };

  handleError = () => {
    this.#clearTimer();

    const delay = IMAGE_RETRY_DELAYS_MS[this.#failures];
    if (delay === undefined) {
      this.exhausted = true;
      return;
    }

    this.#failures += 1;
    this.#timer = setTimeout(() => {
      this.reloadKey += 1;
    }, delay);
  };

  #reset() {
    this.#clearTimer();
    this.#failures = 0;
    this.exhausted = false;
  }

  #clearTimer() {
    if (this.#timer === undefined) return;

    clearTimeout(this.#timer);
    this.#timer = undefined;
  }
}
