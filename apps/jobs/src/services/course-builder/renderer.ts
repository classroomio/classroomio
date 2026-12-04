import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

import { isPrivateAddress, type PageRenderer } from '@cio/course-builder';
import { chromium, type Browser, type BrowserContext, type Request, type Response } from 'playwright-core';

import { log } from '../../utils/logger';

import { EGRESS_REFUSED_HEADER, startEgressProxy, type EgressProxy } from './egress-proxy';

export interface RendererPolicy {
  /** Whether the browser may send a request to this host. Default: every address it resolves to is public. */
  allowHost(hostname: string): Promise<boolean>;
  /** Whether a response may come from this address. Default: the address is public. */
  allowAddress(ipAddress: string, hostname: string): boolean;
}

export interface RendererOptions {
  /** The crawler's identity, `Name/version (+contact URL)`; robots.txt is matched on `Name`. */
  userAgent: string;
  /** A DevTools-protocol endpoint of a hosted browser. Without it, a local headless Chromium is launched. */
  cdpEndpoint?: string;
  /** Pages rendered at the same time. Each one is an isolated browser context. */
  maxConcurrentPages?: number;
  /** Restart the browser after this many renders, because Chromium's memory grows over time. */
  recycleAfter?: number;
  policy?: RendererPolicy;
}

export interface ManagedRenderer extends PageRenderer {
  /** Opens the browser now and keeps it for the renders that follow; false when no browser can be launched or reached. */
  available(): Promise<boolean>;
  /**
   * Runs `run` in a fresh context of the renderer's browser, one at a time, outside the slots renders take. For pages
   * the caller serves itself through `context.route`, such as the page theme harness; nothing is fetched for it.
   * Every action in the context times out after 10 seconds, and the context is closed, rejecting the run, when
   * `signal` aborts or after `CONTEXT_DEADLINE_MS`. Service workers are not blocked there: Playwright blocks them by
   * patching `navigator`, which throws inside a sandboxed frame.
   */
  withContext<T>(run: (context: BrowserContext) => Promise<T>, options?: { signal?: AbortSignal }): Promise<T>;
  close(): Promise<void>;
}

export class RenderBlockedError extends Error {
  constructor(
    readonly url: string,
    readonly address: string
  ) {
    super(`Rendering ${url} reached a private address`);
    this.name = 'RenderBlockedError';
  }
}

const BLOCKED_RESOURCE_TYPES = new Set(['image', 'media', 'font']);
const DATA_RESOURCE_TYPES = new Set(['fetch', 'xhr']);
const MAX_OBSERVED_JSON = 50;
const MAX_OBSERVED_JSON_BYTES = 2 * 1024 * 1024;
const JSON_CAPTURE_GRACE_MS = 2_000;
const SETTLE_CEILING_MS = 10_000;
const SETTLE_CHECK_MS = 250;
const SETTLE_QUIET_MS = 750;
const LONG_LIVED_REQUEST_MS = 2_500;
const NON_CONTENT_RESOURCE_TYPES = new Set(['eventsource', 'websocket', 'ping']);
const CONTEXT_ACTION_TIMEOUT_MS = 10_000;
/** The longest a `withContext` run may take: the theme harness takes about 10 seconds a theme. */
export const CONTEXT_DEADLINE_MS = 180_000;
/** The longest a context's close is awaited before its slot is freed, for a browser that stops answering. */
const CONTEXT_CLOSE_MS = 5_000;

async function resolvesToPublicAddresses(hostname: string): Promise<boolean> {
  const bare = hostname.replace(/^\[|\]$/g, '');
  if (isIP(bare)) return !isPrivateAddress(bare);

  try {
    const addresses = await dns.lookup(bare, { all: true });

    return addresses.length > 0 && addresses.every((entry) => !isPrivateAddress(entry.address));
  } catch {
    return false;
  }
}

export const PUBLIC_ONLY_POLICY: RendererPolicy = {
  allowHost: resolvesToPublicAddresses,
  allowAddress: (ipAddress) => !isPrivateAddress(ipAddress)
};

class Slots {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly size: number) {}

  /** Waits for a free slot; rejects with the signal's reason, giving up its place, if the signal aborts first. */
  async acquire(signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    if (this.active < this.size) {
      this.active += 1;

      return;
    }

    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const at = this.waiting.indexOf(granted);
        if (at >= 0) this.waiting.splice(at, 1);
        reject(signal?.reason);
      };
      const granted = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiting.push(granted);
    });
  }

  /** Hands the slot to the next waiter, or frees it when nobody waits. */
  release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.active -= 1;
  }

  get idle(): boolean {
    return this.active === 0;
  }
}

/** Waits for `closing` at most `boundMs`: a browser that stops answering never settles its close. */
async function withinClose(closing: Promise<void>, boundMs: number): Promise<void> {
  let bound: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    closing.catch(() => undefined),
    new Promise<void>((resolve) => {
      bound = setTimeout(resolve, boundMs);
    })
  ]);
  clearTimeout(bound);
}

/** Closes a context, waiting `CONTEXT_CLOSE_MS` at most (`withinClose`). */
async function closeWithin(context: BrowserContext | null): Promise<void> {
  if (!context) return;

  await withinClose(context.close(), CONTEXT_CLOSE_MS);
}

async function guardContext(
  context: BrowserContext,
  policy: RendererPolicy
): Promise<(hostname: string) => Promise<boolean>> {
  const allowedHosts = new Map<string, Promise<boolean>>();
  const isAllowed = (hostname: string) => {
    let decision = allowedHosts.get(hostname);
    if (!decision) {
      decision = policy.allowHost(hostname);
      allowedHosts.set(hostname, decision);
    }

    return decision;
  };

  await context.route('**/*', async (route) => {
    const request = route.request();
    const target = new URL(request.url());
    const isWeb = target.protocol === 'http:' || target.protocol === 'https:';
    if (!isWeb || BLOCKED_RESOURCE_TYPES.has(request.resourceType())) return route.abort();

    if (!(await isAllowed(target.hostname))) return route.abort('blockedbyclient');
    if (!DATA_RESOURCE_TYPES.has(request.resourceType())) return route.continue();

    const identityHeaders = { ...request.headers(), 'accept-encoding': 'identity' };

    return route.continue({ headers: identityHeaders });
  });
  await context.routeWebSocket(/.*/, (socket) => socket.close());

  return isAllowed;
}

/**
 * The parsed body of a successful JSON response whose size is known to fit `MAX_OBSERVED_JSON_BYTES` before it is read:
 * an uncompressed body, by its declared length and then by the bytes received. Undefined otherwise, or when it is not
 * valid JSON. Waits for the body to finish arriving.
 */
async function readJson(response: Response): Promise<unknown | undefined> {
  const headers = response.headers();
  const isJson = (headers['content-type'] ?? '').includes('json');
  const encoding = (headers['content-encoding'] ?? 'identity').trim().toLowerCase();
  const declaredBytes = Number(headers['content-length'] ?? 0);
  if (!isJson || response.status() !== 200 || encoding !== 'identity') return undefined;
  if (declaredBytes > MAX_OBSERVED_JSON_BYTES) return undefined;

  try {
    if (await response.finished()) return undefined;

    const { responseBodySize } = await response.request().sizes();
    if (responseBodySize > MAX_OBSERVED_JSON_BYTES) return undefined;

    const body = await response.body();

    return JSON.parse(body.toString('utf8'));
  } catch {
    return undefined;
  }
}

/** Settles once `work` does or `ms` have passed, whichever is first. */
async function waitAtMost(work: Promise<unknown>, ms: number): Promise<void> {
  await Promise.race([work, delay(ms)]);
}

/**
 * The browser's user agent: our crawler's name and contact inside a standard Chrome string, as rendering crawlers such
 * as Googlebot send theirs. It names us honestly, so robots.txt groups and blocks for our crawler still apply; the
 * Chrome part only tells sites which engine renders, because some refuse a bare crawler name before rendering anything.
 */
export function browserUserAgent(identity: string, chromeVersion: string): string {
  const match = identity.match(/^(\S+)\s*\(\+?([^)]*)\)$/);
  const compatible = match ? `${match[1]}; +${match[2]}` : identity;

  return `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ${compatible}) Chrome/${chromeVersion} Safari/537.36`;
}

/**
 * Whether a response may be kept, given the address it came from. The main frame's document (`mainDocument`) whose
 * address the browser does not report fails closed; a subresource without one is allowed, because its host was checked
 * when it was requested.
 */
export function responseAllowed(
  policy: RendererPolicy,
  server: { ipAddress: string } | null,
  hostname: string,
  mainDocument: boolean
): boolean {
  if (!server) return !mainDocument;

  return policy.allowAddress(server.ipAddress, hostname);
}

function isMainDocument(request: Request): boolean {
  try {
    return request.isNavigationRequest() && request.frame().parentFrame() === null;
  } catch {
    return false;
  }
}

/**
 * A headless browser for pages that are empty until their scripts run. Each render gets its own context; requests to
 * hosts that resolve to private addresses are refused before they are sent. A launched browser sends every connection,
 * loopback and each redirect hop included, through an egress proxy of the render's own that resolves the host once,
 * refuses private addresses and connects to the address it checked, so each refusal belongs to the render that caused
 * it; WebRTC may only use proxied connections. A render fails with
 * `RenderBlockedError` when the main frame's document, on any redirect hop, was refused by the proxy or came from an
 * address the browser does not report, and when any response, subresources included, came from a private address
 * without passing through the proxy, because its content may already be in the page. A subresource the proxy refused
 * never connected, so it is dropped and logged. A browser reached over `cdpEndpoint` has no egress proxy: its host must
 * enforce its own egress policy and report each response's real remote address, and a render there fails on any
 * response from a private address. WebSockets, downloads, images, media and fonts are refused. After the document's content has
 * loaded, a render finishes once the network is idle, or once the page's text and network have been quiet for a moment
 * with no recent request still open, and after 10 seconds at most. It keeps the JSON bodies the page loaded that
 * arrived uncompressed (data requests ask for that) within the size limit, whole by then or within a short grace; the
 * rest are dropped when the context closes. Never fills forms or waits out anti-bot pages. A render's `signal` gives up
 * its wait for a slot, or closes its context mid-render. A browser that failed to launch is launched again next time.
 */
export function createRenderer(options: RendererOptions): ManagedRenderer {
  const policy = options.policy ?? PUBLIC_ONLY_POLICY;
  const slots = new Slots(options.maxConcurrentPages ?? 3);
  const contextSlots = new Slots(1);
  const recycleAfter = options.recycleAfter ?? 200;
  let browser: Promise<Browser> | null = null;
  let egress: Promise<EgressProxy> | null = null;
  let rendersOnBrowser = 0;

  const openBrowser = (): Promise<Browser> => {
    const opening = (async () => {
      if (options.cdpEndpoint) return chromium.connectOverCDP(options.cdpEndpoint);

      egress ??= startEgressProxy({ allowAddress: policy.allowAddress }).catch((error: unknown) => {
        egress = null;
        throw error;
      });
      const proxy = await egress;

      return chromium.launch({
        headless: true,
        chromiumSandbox: true,
        proxy: { server: proxy.server, bypass: '<-loopback>' },
        args: ['--disable-dev-shm-usage', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']
      });
    })().then((instance) => {
      instance.on('disconnected', () => {
        if (browser === opening) browser = null;
      });

      return instance;
    });
    opening.catch(() => {
      if (browser === opening) browser = null;
    });

    return opening;
  };

  const recycleWhenIdle = async () => {
    if (!browser || rendersOnBrowser < recycleAfter || !slots.idle || !contextSlots.idle) return;

    const old = browser;
    browser = null;
    await old.then((instance) => withinClose(instance.close(), CONTEXT_CLOSE_MS)).catch(() => undefined);
  };

  const currentBrowser = async (): Promise<Browser> => {
    if (!browser) {
      browser = openBrowser();
      rendersOnBrowser = 0;
    }
    rendersOnBrowser += 1;

    return browser;
  };

  return {
    async available() {
      browser ??= openBrowser();
      try {
        await browser;

        return true;
      } catch {
        browser = null;

        return false;
      }
    },

    async withContext(run, { signal } = {}) {
      await contextSlots.acquire(signal);
      const stop = new AbortController();
      const deadline = setTimeout(
        () => stop.abort(new Error(`The browser context passed its ${CONTEXT_DEADLINE_MS / 1000}-second deadline`)),
        CONTEXT_DEADLINE_MS
      );
      const onAbort = () => stop.abort(signal?.reason);
      signal?.addEventListener('abort', onAbort, { once: true });
      const closed = new Promise<never>((_, reject) => {
        stop.signal.addEventListener('abort', () => reject(stop.signal.reason), { once: true });
      });
      closed.catch(() => undefined);
      if (signal?.aborted) onAbort();
      let opened: BrowserContext | null = null;
      let closing: Promise<void> | null = null;
      /** The one close of the context this run opened: the abort listener and the cleanup wait on the same close. */
      const close = () => (closing ??= closeWithin(opened));

      // The browser may still be starting when the run is stopped: whenever its context opens, it is closed.
      const opening = (async () => {
        const instance = await currentBrowser();
        stop.signal.throwIfAborted();
        const context = await instance.newContext({ acceptDownloads: false });
        opened = context;
        context.setDefaultTimeout(CONTEXT_ACTION_TIMEOUT_MS);
        stop.signal.addEventListener('abort', () => void close(), { once: true });
        if (stop.signal.aborted) await close();
        stop.signal.throwIfAborted();

        return context;
      })();
      opening.catch(() => undefined);

      try {
        opened = await Promise.race([opening, closed]);
        const running = run(opened);
        running.catch(() => undefined);

        return await Promise.race([running, closed]);
      } finally {
        clearTimeout(deadline);
        signal?.removeEventListener('abort', onAbort);
        stop.abort(new Error('The browser context is closed'));
        await close();
        contextSlots.release();
        await recycleWhenIdle();
      }
    },

    async render(url, { timeoutMs, signal, onStart }) {
      await slots.acquire(signal);
      let context: BrowserContext | null = null;
      let proxy: EgressProxy | null = null;
      const closeOnAbort = () => void context?.close().catch(() => undefined);
      signal?.addEventListener('abort', closeOnAbort, { once: true });

      try {
        onStart?.();
        const instance = await currentBrowser();
        proxy = options.cdpEndpoint ? null : await startEgressProxy({ allowAddress: policy.allowAddress });
        const refusals = new Map<string, string>();
        proxy?.onRefused(({ hostname, port, address }) => refusals.set(`${hostname}:${port}`, address));
        const userAgent = browserUserAgent(options.userAgent, instance.version());
        const contextProxy = proxy ? { proxy: { server: proxy.server, bypass: '<-loopback>' } } : {};
        context = await instance.newContext({
          userAgent,
          acceptDownloads: false,
          serviceWorkers: 'block',
          javaScriptEnabled: true,
          ...contextProxy
        });
        if (signal?.aborted) throw signal.reason;
        await guardContext(context, policy);

        const observedJson: Array<{ url: string; body: unknown }> = [];
        const pending: Array<Promise<void>> = [];
        const captures: Array<Promise<void>> = [];
        const mainResponseStatuses: Array<{ url: string; status: number }> = [];
        let captureInflight = 0;
        const captureJson = async (response: Response) => {
          const body = await readJson(response);
          if (body !== undefined && observedJson.length < MAX_OBSERVED_JSON) {
            observedJson.push({ url: response.url(), body });
          }
        };
        let violation: { url: string; address: string } | null = null;

        context.on('response', (response) => {
          if (isMainDocument(response.request())) {
            mainResponseStatuses.push({ url: response.url(), status: response.status() });
          }
          const capture = observedJson.length + captureInflight < MAX_OBSERVED_JSON;
          if (capture) captureInflight += 1;
          let capturing = false;
          const releaseCapture = () => {
            if (capture) captureInflight -= 1;
          };
          pending.push(
            (async () => {
              try {
                const server = await response.serverAddr().catch(() => null);
                const target = new URL(response.url());
                const hostname = target.hostname;
                const mainDocument = isMainDocument(response.request());
                const viaProxy =
                  server !== null &&
                  proxy !== null &&
                  server.ipAddress === proxy.address.ipAddress &&
                  server.port === proxy.address.port;
                const proxyAnswered = viaProxy && target.protocol === 'http:';
                const refused = proxyAnswered ? response.headers()[EGRESS_REFUSED_HEADER] : undefined;
                if (refused || !(viaProxy || responseAllowed(policy, server, hostname, mainDocument))) {
                  const address = refused ?? server?.ipAddress ?? 'unknown';
                  if (mainDocument || !refused) violation ??= { url: response.url(), address };
                  log.warn('course builder renderer: blocked a response', {
                    resourceType: response.request().resourceType(),
                    address,
                    hostname,
                    mainDocument
                  });

                  return;
                }

                if (capture) {
                  capturing = true;
                  captures.push(captureJson(response).finally(releaseCapture));
                }
              } finally {
                if (!capturing) releaseCapture();
              }
            })()
          );
        });

        context.on('requestfailed', (request) => {
          if (!isMainDocument(request)) return;

          const target = new URL(request.url());
          const port = Number(target.port) || (target.protocol === 'https:' ? 443 : 80);
          const address = refusals.get(`${target.hostname.replace(/^\[|\]$/g, '')}:${port}`);
          if (address) violation ??= { url: request.url(), address };
        });

        const page = await context.newPage();
        const openRequests = new Map<Request, number>();
        let lastActivityAt = Date.now();
        const settleRequest = (request: Request) => {
          if (openRequests.delete(request)) lastActivityAt = Date.now();
        };
        page.on('request', (request) => {
          if (NON_CONTENT_RESOURCE_TYPES.has(request.resourceType())) return;

          openRequests.set(request, Date.now());
          lastActivityAt = Date.now();
        });
        page.on('requestfinished', settleRequest);
        page.on('requestfailed', settleRequest);

        const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs }).catch((error) => {
          const blocked = violation as { url: string; address: string } | null;
          throw blocked ? new RenderBlockedError(blocked.url, blocked.address) : error;
        });
        const settleBy = Date.now() + Math.min(SETTLE_CEILING_MS, timeoutMs);
        const settleIn = () => Math.max(0, settleBy - Date.now());
        const throwIfUnsettled = (reason: string) => {
          if (Date.now() >= settleBy) throw new Error(reason);
        };
        const networkIdle = page
          .waitForLoadState('networkidle', { timeout: Math.min(SETTLE_CEILING_MS, timeoutMs) })
          .then(
            () => true,
            () => false
          );
        let lastText: string | null = null;
        while (Date.now() < settleBy) {
          if (await Promise.race([networkIdle, delay(SETTLE_CHECK_MS, false)])) break;

          const text = await Promise.race([
            page.evaluate(() => document.body?.innerText ?? '').catch(() => null),
            delay(settleIn(), 'settle-expired').then(() => {
              throw new Error('The page stayed busy past the settle deadline');
            })
          ]);
          const now = Date.now();
          if (text !== lastText) {
            lastText = text;
            lastActivityAt = now;
            continue;
          }

          const recentRequestOpen = [...openRequests.values()].some(
            (openedAt) => now - openedAt < LONG_LIVED_REQUEST_MS
          );
          if (now - lastActivityAt >= SETTLE_QUIET_MS && !recentRequestOpen) break;
        }
        throwIfUnsettled('The page stayed busy past the settle deadline');
        const mainResponses = [...mainResponseStatuses].reverse();
        const html = await Promise.race([
          page.content(),
          delay(settleIn(), 'settle-expired').then(() => {
            throw new Error('The page stayed busy past the settle deadline');
          })
        ]);
        const finalUrl = page.url();
        await Promise.race([
          Promise.all(pending),
          delay(settleIn(), 'settle-expired').then(() => {
            throw new Error('The page stayed busy past the settle deadline');
          })
        ]);
        await waitAtMost(Promise.all(captures), JSON_CAPTURE_GRACE_MS);

        if (signal?.aborted) throw signal.reason;

        const blocked = violation as { url: string; address: string } | null;
        if (blocked) throw new RenderBlockedError(blocked.url, blocked.address);

        const mainStatus = mainResponses.find((entry) => entry.url === finalUrl)?.status;
        return { finalUrl, status: mainStatus ?? response?.status() ?? 0, html, observedJson: [...observedJson] };
      } finally {
        signal?.removeEventListener('abort', closeOnAbort);
        await closeWithin(context);
        await proxy?.close();
        slots.release();
        await recycleWhenIdle();
      }
    },

    async close() {
      const instance = browser;
      const proxy = egress;
      browser = null;
      egress = null;
      await instance?.then((opened) => opened.close()).catch(() => undefined);
      await proxy?.then((opened) => opened.close()).catch(() => undefined);
    }
  };
}
