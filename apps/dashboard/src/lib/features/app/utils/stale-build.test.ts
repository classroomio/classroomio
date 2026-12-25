import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updated } from '$app/state';

import {
  checkForNewerBuild,
  dropStaleBuildChunkErrors,
  isChunkLoadError,
  reloadUnlessJustReloaded,
  stopPreloadingLinks,
  watchChunkLoadFailures
} from './stale-build';

const CHROMIUM_CHUNK_ERROR = new TypeError(
  'Failed to fetch dynamically imported module: https://app.classroomio.com/_app/immutable/nodes/0.BRp91yrC.js'
);
const FIREFOX_CHUNK_ERROR = new TypeError(
  'error loading dynamically imported module: https://acme.myclassroomio.com/_app/immutable/chunks/B5NX0DG2.js'
);
const SAFARI_CHUNK_ERROR = new TypeError('Importing a module script failed.');
const VITE_CSS_CHUNK_ERROR = new Error('Unable to preload CSS for /_app/immutable/assets/0.D1fzSWvq.css');
const UNDEFINED_NODE_ERROR = new TypeError("Cannot read properties of undefined (reading 'universal')");

const DASHBOARD_SRC = fileURLToPath(new URL('../../../../', import.meta.url));
const UI_SRC = fileURLToPath(new URL('../../../../../../../packages/ui/src/', import.meta.url));

function waitForPendingWork(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function importFreshStaleBuild() {
  vi.resetModules();
  const [appState, staleBuild] = await Promise.all([import('$app/state'), import('./stale-build')]);

  return { ...staleBuild, freshUpdated: appState.updated };
}

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    }
  };
}

function findSourceFilesMentioning(root: string, text: string): string[] {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(svelte|ts|js)$/.test(file) && !/\.(test|spec)\.ts$/.test(file))
    .map((file) => path.join(root, file))
    .filter((file) => readFileSync(file, 'utf8').includes(text));
}

beforeEach(() => {
  updated.current = false;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('isChunkLoadError', () => {
  it('recognises a chunk that failed to load in Chromium, Firefox, Safari and Vite', () => {
    expect(isChunkLoadError(CHROMIUM_CHUNK_ERROR)).toBe(true);
    expect(isChunkLoadError(FIREFOX_CHUNK_ERROR)).toBe(true);
    expect(isChunkLoadError(SAFARI_CHUNK_ERROR)).toBe(true);
    expect(isChunkLoadError(VITE_CSS_CHUNK_ERROR)).toBe(true);
  });

  it('ignores other errors and non-errors', () => {
    expect(isChunkLoadError(UNDEFINED_NODE_ERROR)).toBe(false);
    expect(isChunkLoadError(CHROMIUM_CHUNK_ERROR.message)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe('checkForNewerBuild', () => {
  it('answers without a request once a newer build is known', async () => {
    updated.current = true;
    const check = vi.spyOn(updated, 'check');

    await expect(checkForNewerBuild()).resolves.toBe(true);
    expect(check).not.toHaveBeenCalled();
  });

  it('shares one version request between concurrent callers', async () => {
    const check = vi.spyOn(updated, 'check').mockResolvedValue(true);

    await expect(Promise.all([checkForNewerBuild(), checkForNewerBuild()])).resolves.toEqual([true, true]);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('asks again after the previous request settles', async () => {
    const check = vi.spyOn(updated, 'check').mockResolvedValue(false);

    await checkForNewerBuild();
    await checkForNewerBuild();

    expect(check).toHaveBeenCalledTimes(2);
  });
});

describe('watchChunkLoadFailures', () => {
  it('leaves vite:preloadError un-prevented so the failed import rejects instead of resolving to undefined', () => {
    vi.spyOn(updated, 'check').mockResolvedValue(true);
    const target = new EventTarget();
    const stopWatching = watchChunkLoadFailures(target, vi.fn());
    const event = new Event('vite:preloadError', { cancelable: true });

    target.dispatchEvent(event);
    stopWatching();

    expect(event.defaultPrevented).toBe(false);
  });

  it('checks for a newer build on each failure until stopped', () => {
    const check = vi.spyOn(updated, 'check').mockResolvedValue(false);
    const target = new EventTarget();
    const stopWatching = watchChunkLoadFailures(target, vi.fn());

    target.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    stopWatching();
    target.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));

    expect(check).toHaveBeenCalledTimes(1);
  });

  it('reloads a page that fails to start because a newer build removed its chunks', async () => {
    const { freshUpdated, watchChunkLoadFailures: watchFresh } = await importFreshStaleBuild();
    vi.spyOn(freshUpdated, 'check').mockResolvedValue(true);
    const reload = vi.fn();
    const target = new EventTarget();
    const stopWatching = watchFresh(target, reload);

    target.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    await waitForPendingWork();
    stopWatching();

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload a page that fails to start on the current build', async () => {
    const { freshUpdated, watchChunkLoadFailures: watchFresh } = await importFreshStaleBuild();
    vi.spyOn(freshUpdated, 'check').mockResolvedValue(false);
    const reload = vi.fn();
    const target = new EventTarget();
    const stopWatching = watchFresh(target, reload);

    target.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    await waitForPendingWork();
    stopWatching();

    expect(reload).not.toHaveBeenCalled();
  });

  it('never reloads once the app has started, so unsaved work survives', async () => {
    const { freshUpdated, markAppStarted, watchChunkLoadFailures: watchFresh } = await importFreshStaleBuild();
    vi.spyOn(freshUpdated, 'check').mockResolvedValue(true);
    const reload = vi.fn();
    const target = new EventTarget();
    const stopWatching = watchFresh(target, reload);

    markAppStarted();
    target.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    await waitForPendingWork();
    stopWatching();

    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload when the app starts while the version check is in flight', async () => {
    const { freshUpdated, markAppStarted, watchChunkLoadFailures: watchFresh } = await importFreshStaleBuild();
    let answerVersionCheck: (isNewer: boolean) => void = () => {};
    vi.spyOn(freshUpdated, 'check').mockReturnValue(
      new Promise((resolve) => {
        answerVersionCheck = resolve;
      })
    );
    const reload = vi.fn();
    const target = new EventTarget();
    const stopWatching = watchFresh(target, reload);

    target.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    markAppStarted();
    answerVersionCheck(true);
    await waitForPendingWork();
    stopWatching();

    expect(reload).not.toHaveBeenCalled();
  });

  it('is the only vite:preloadError listener in the dashboard and UI package', () => {
    const listenerFiles = [DASHBOARD_SRC, UI_SRC].flatMap((root) =>
      findSourceFilesMentioning(root, 'vite:preloadError')
    );

    expect(listenerFiles).toEqual([path.join(DASHBOARD_SRC, 'lib/features/app/utils/stale-build.ts')]);
  });
});

describe('reloadUnlessJustReloaded', () => {
  it('reloads at most once a minute so a page that keeps failing cannot loop', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
    const reloadPage = vi.fn();
    const storage = createMemoryStorage();

    expect(reloadUnlessJustReloaded(reloadPage, () => storage)).toBe(true);
    vi.advanceTimersByTime(59_000);
    expect(reloadUnlessJustReloaded(reloadPage, () => storage)).toBe(false);
    vi.advanceTimersByTime(2_000);
    expect(reloadUnlessJustReloaded(reloadPage, () => storage)).toBe(true);
    expect(reloadPage).toHaveBeenCalledTimes(2);
  });

  it('does not reload when session storage is blocked', () => {
    const reloadPage = vi.fn();

    const reloaded = reloadUnlessJustReloaded(reloadPage, () => {
      throw new DOMException('Access is denied for this document.', 'SecurityError');
    });

    expect(reloaded).toBe(false);
    expect(reloadPage).not.toHaveBeenCalled();
  });
});

describe('dropStaleBuildChunkErrors', () => {
  const sentryEvent = { event_id: 'event-1' };

  it('drops a chunk-load error once a newer build is deployed', async () => {
    vi.spyOn(updated, 'check').mockResolvedValue(true);

    await expect(
      dropStaleBuildChunkErrors(sentryEvent, { originalException: CHROMIUM_CHUNK_ERROR })
    ).resolves.toBeNull();
  });

  it('reports a chunk-load error while this tab runs the current build', async () => {
    vi.spyOn(updated, 'check').mockResolvedValue(false);

    await expect(dropStaleBuildChunkErrors(sentryEvent, { originalException: SAFARI_CHUNK_ERROR })).resolves.toBe(
      sentryEvent
    );
  });

  it('reports every other error without checking the version', async () => {
    const check = vi.spyOn(updated, 'check');

    await expect(dropStaleBuildChunkErrors(sentryEvent, { originalException: UNDEFINED_NODE_ERROR })).resolves.toBe(
      sentryEvent
    );
    expect(check).not.toHaveBeenCalled();
  });
});

describe('stopPreloadingLinks', () => {
  it('turns off link preloading on the element', () => {
    const body = { dataset: { sveltekitPreloadData: 'hover' } } as unknown as HTMLElement;

    stopPreloadingLinks(body);

    expect(body.dataset.sveltekitPreloadData).toBe('off');
  });
});
