const STOP_AFTER_MS = 60_000;

/**
 * Calls `onFinished` when a request to `origin` that is already on its way finishes. Requests that
 * start later are ignored. Returns a function that stops watching, which also happens after a minute.
 */
export function watchRequestsInFlight(origin: string, onFinished: () => void): () => void {
  const watchedOrigin = new URL(origin).origin;
  const watchingSince = performance.now();

  const observer = new PerformanceObserver((list) => {
    const hasFinished = list
      .getEntries()
      .some((entry) => entry.startTime < watchingSince && new URL(entry.name).origin === watchedOrigin);

    if (hasFinished) onFinished();
  });

  observer.observe({ type: 'resource' });

  const timer = setTimeout(() => observer.disconnect(), STOP_AFTER_MS);

  return () => {
    clearTimeout(timer);
    observer.disconnect();
  };
}
