import { env } from '../../config/env';
import { log } from '../../utils/logger';

import { createRenderer, type ManagedRenderer } from './renderer';

/** Same identity as the course-builder fetcher, so sites see one crawler and one robots group. */
export const COURSE_BUILDER_USER_AGENT = 'ClassroomIO-CourseBuilder/0.1 (+https://classroomio.com)';
const DEFAULT_CONCURRENT_PAGES = 3;
/** How long a failed browser probe stands before the next build probes again. */
export const RENDERER_PROBE_RETRY_MS = 5 * 60_000;

let shared: Promise<ManagedRenderer | null> | null = null;
let probeAgainAt = Number.POSITIVE_INFINITY;

async function openRenderer(): Promise<ManagedRenderer | null> {
  const parsed = Number.parseInt(env.COURSE_BUILDER_RENDERER_CONCURRENCY ?? '', 10);
  const maxConcurrentPages = Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_CONCURRENT_PAGES;
  if (env.COURSE_BUILDER_RENDERER_CONCURRENCY != null && maxConcurrentPages !== parsed) {
    log.warn('course builder: invalid renderer concurrency, using the default', {
      value: env.COURSE_BUILDER_RENDERER_CONCURRENCY,
      maxConcurrentPages
    });
  }
  const renderer = createRenderer({
    userAgent: COURSE_BUILDER_USER_AGENT,
    cdpEndpoint: env.COURSE_BUILDER_RENDERER_CDP_URL || undefined,
    maxConcurrentPages
  });
  if (await renderer.available()) return renderer;

  log.warn('course builder: no headless browser, so pages that are empty until their scripts run are skipped', {
    cdpEndpoint: Boolean(env.COURSE_BUILDER_RENDERER_CDP_URL)
  });
  await renderer.close();

  return null;
}

/**
 * The worker's one renderer: the hosted browser at `COURSE_BUILDER_RENDERER_CDP_URL`, else a local headless Chromium.
 * A renderer that opened is kept; `null` when neither is there, and the reader then skips pages that need scripts. A
 * failed probe stands for `RENDERER_PROBE_RETRY_MS`, then the next build probes again.
 */
export function rendererFromEnv(): Promise<ManagedRenderer | null> {
  if (shared && Date.now() < probeAgainAt) return shared;

  probeAgainAt = Number.POSITIVE_INFINITY;
  const probing = openRenderer()
    .catch(() => null)
    .then((renderer) => {
      if (!renderer) probeAgainAt = Date.now() + RENDERER_PROBE_RETRY_MS;

      return renderer;
    });
  shared = probing;

  return probing;
}

export async function closeRenderer(): Promise<void> {
  const pending = shared;
  shared = null;
  probeAgainAt = Number.POSITIVE_INFINITY;
  const instance = await pending;
  await instance?.close();
}
