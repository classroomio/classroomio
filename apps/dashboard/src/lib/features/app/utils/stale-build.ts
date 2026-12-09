import { updated } from '$app/state';

const CHUNK_LOAD_ERROR_MESSAGES = [
  'Failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'Importing a module script failed',
  'Unable to preload CSS'
];

const RELOADED_AT_STORAGE_KEY = 'cio:stale-build-reloaded-at';
const RELOAD_COOLDOWN_MS = 60_000;

let pendingVersionCheck: Promise<boolean> | null = null;
let hasAppStarted = false;

/** True when `error` is the browser's or Vite's failure to load a lazily imported JavaScript or CSS chunk. */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  return CHUNK_LOAD_ERROR_MESSAGES.some((message) => error.message.includes(message));
}

/** Resolves true when the server runs a newer build than this tab. Concurrent calls share one version request. */
export function checkForNewerBuild(): Promise<boolean> {
  if (updated.current) return Promise.resolve(true);

  pendingVersionCheck ??= updated.check().finally(() => {
    pendingVersionCheck = null;
  });

  return pendingVersionCheck;
}

/** Call once the app has hydrated. From then on a chunk that fails to load never reloads the page. */
export function markAppStarted(): void {
  hasAppStarted = true;
}

/**
 * Reloads the page unless this tab already reloaded for a newer build in the last minute, so HTML that keeps naming
 * deleted chunks cannot loop. Returns whether it reloaded.
 */
export function reloadUnlessJustReloaded(
  reloadPage: () => void = () => window.location.reload(),
  getStorage: () => Pick<Storage, 'getItem' | 'setItem'> = () => window.sessionStorage
): boolean {
  const now = Date.now();

  try {
    const storage = getStorage();
    const lastReloadedAt = Number(storage.getItem(RELOADED_AT_STORAGE_KEY));
    if (now - lastReloadedAt < RELOAD_COOLDOWN_MS) return false;

    storage.setItem(RELOADED_AT_STORAGE_KEY, String(now));
  } catch {
    // Browsers throw on sessionStorage access where storage is blocked, such as sandboxed or third-party iframes.
    return false;
  }

  reloadPage();

  return true;
}

/**
 * Checks for a newer build whenever Vite fails to load a lazy chunk. Never prevents the event, so the failed
 * `import()` still rejects with its real error. A failure before the app has started on a superseded build means the
 * page's HTML names deleted chunks and nothing on it works yet, so the page reloads once. Returns a function that
 * stops listening.
 */
export function watchChunkLoadFailures(
  target: EventTarget = window,
  reload: () => void = reloadUnlessJustReloaded
): () => void {
  async function reloadIfStartedOnSupersededBuild() {
    const failedBeforeAppStarted = !hasAppStarted;
    const isNewerBuildDeployed = await checkForNewerBuild();
    if (!failedBeforeAppStarted || !isNewerBuildDeployed) return;

    reload();
  }

  function handleChunkLoadFailure() {
    void reloadIfStartedOnSupersededBuild();
  }

  target.addEventListener('vite:preloadError', handleChunkLoadFailure);

  return () => target.removeEventListener('vite:preloadError', handleChunkLoadFailure);
}

/** Sentry `beforeSend`: drops a chunk-load error once a newer build is deployed and passes every other event through. */
export async function dropStaleBuildChunkErrors<TEvent>(
  event: TEvent,
  hint: { originalException?: unknown }
): Promise<TEvent | null> {
  if (!isChunkLoadError(hint.originalException)) return event;

  const isNewerBuildDeployed = await checkForNewerBuild();

  return isNewerBuildDeployed ? null : event;
}

/** Stops SvelteKit from preloading link targets on hover or tap, which would import chunks of this tab's build. */
export function stopPreloadingLinks(body: HTMLElement = document.body): void {
  body.dataset.sveltekitPreloadData = 'off';
}
