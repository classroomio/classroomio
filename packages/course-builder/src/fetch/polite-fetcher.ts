import { untilAborted } from './abort';
import { createNodeFetcher } from './node-fetcher';
import { ALLOW_ALL_ROBOTS, DISALLOW_ALL_ROBOTS, parseRobots, type RobotsRules } from './robots';
import {
  FetchError,
  type FetchFailure,
  type FetchOptions,
  type FetchResponse,
  type Fetcher,
  type HostPause
} from './types';

export interface PoliteFetcherOptions {
  /** The product token matched against robots.txt user-agent lines, e.g. `ClassroomIO-CourseBuilder`. */
  productToken: string;
  minGapMs?: number;
  maxCrawlDelayMs?: number;
  maxRetries?: number;
  maxRetryWaitMs?: number;
  /** The longest a 429 or 503 is waited out before the host is paused instead: past this, the page is skipped. */
  maxStatusWaitMs?: number;
  /** Consecutive 429/503 answers that pause the host, so a throttled site costs a source its tail and no more. */
  throttleAfter?: number;
  throttleCooldownMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const RETRY_STATUSES = new Set([429, 503]);
/** The gap a host gets after it answers 429 or 503, doubled on each later one up to the crawl-delay ceiling. */
const SLOWED_GAP_MS = 1_000;
const TRANSIENT_FAILURES = new Set<FetchFailure>(['unreachable', 'timeout']);
const NETWORK_RETRY_MS = 2_000;
/**
 * A 429 is answered by waiting it out only when the site asks for a short wait. A site that asks for a long one, or that
 * throttles twice in a row, is paused instead: for as long as its `Retry-After` asks, up to `HOST_MEMORY_MS`, else for
 * at most its cooldown. Its requests fail at once as `rate-limited`, carrying the pause, so none holds the host's queue
 * for the wait and the site is left alone. The reader waits the pause out and queues those pages again; a source
 * throttled too many separate times keeps what it read and reports the rest.
 */
const MAX_STATUS_WAIT_MS = 5_000;
const THROTTLE_AFTER = 2;
const THROTTLE_COOLDOWN_MS = 60_000;
const SLOW_REFUSAL_MS = 10_000;
const DNS_RETRY_MS = 2_000;
/**
 * How long what the fetcher learned about a host (blocked, unknown to DNS, slowed, its robots.txt) is kept. One fetcher
 * serves every build of a worker, so a host that was down or refusing once is asked again by a later build.
 */
export const HOST_MEMORY_MS = 15 * 60_000;
const SWEEP_EVERY_MS = 60_000;
/**
 * Extra waits before a robots.txt that keeps failing is taken as "disallow everything" (RFC 9309). Failures under load
 * pass within seconds, and giving up early would lose the whole source. A host that stayed silent until every attempt
 * timed out has already been waited on for minutes, so it gets no extra rounds.
 */
const ROBOTS_PATIENCE_MS = [10_000, 20_000, 30_000];
const MAX_REDIRECTS = 5;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Failures that waiting does not change: a host DNS does not know (after the lookup's own retries), a TLS handshake the
 * server refuses, or a certificate that does not match. Retrying them, or waiting for their robots.txt, only delays the
 * answer; discovery probes several subdomains that fail this way under wildcard DNS.
 */
const PERMANENT_NETWORK_FAILURES = new Set([
  'ENOTFOUND',
  'EPROTO',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE'
]);

/** Values per host that are forgotten `HOST_MEMORY_MS` after they were set. */
class HostMemory<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();

  constructor(private readonly now: () => number) {}

  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt > this.now()) return entry.value;

    this.entries.delete(key);

    return undefined;
  }

  set(key: string, value: V): void {
    this.entries.set(key, { value, expiresAt: this.now() + HOST_MEMORY_MS });
  }

  delete(key: string, value?: V): void {
    if (value === undefined || this.entries.get(key)?.value === value) this.entries.delete(key);
  }

  sweep(): void {
    const now = this.now();
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }
  }
}

function isPermanentFailure(error: unknown): error is FetchError {
  return (
    error instanceof FetchError && error.reason === 'unreachable' && PERMANENT_NETWORK_FAILURES.has(error.detail ?? '')
  );
}

interface RobotsInflight {
  controller: AbortController;
  waiters: number;
  promise: Promise<RobotsRules>;
}

/**
 * Wraps a fetcher so each host gets one request at a time, and requests start at most once per gap: the larger of
 * `minGapMs` and the host's robots.txt crawl delay, counted from the previous request's start, as crawlers read
 * `Crawl-delay`. A host that answers 429 or 503 is read more slowly for a while (`SLOWED_GAP_MS`, doubled on each later
 * one). A response slower than the gap is followed at once, still one connection at a time. Refuses URLs robots.txt
 * disallows, retries 429 and 503 answers after their Retry-After, and retries network failures and timeouts with
 * backoff, so a passing glitch never loses a page. A robots.txt that cannot be reached at all means nothing may be read
 * (RFC 9309). What it learns about a host is forgotten after `HOST_MEMORY_MS`. A request's `signal` ends its wait.
 * Page redirects are followed here, one hop at a time, so every hop is held to the same rules before it is sent: its
 * own origin's robots.txt, the caller's `followRedirect`, its own host's queue, gap and pause, and the inner fetcher's
 * address guard. robots.txt redirects are followed the same way, hop by hop in each host's queue, and the rules they
 * reach apply to the origin that was asked.
 */
export class PoliteFetcher implements Fetcher {
  private readonly hostQueues = new Map<string, Promise<unknown>>();
  private readonly lastRequestAt: HostMemory<number>;
  /** Hosts that have answered a page request: only a host's first answer can be a slow refusal. */
  private readonly answeredHosts: HostMemory<true>;
  private readonly blockedHosts: HostMemory<true>;
  private readonly unresolvedHosts: HostMemory<true>;
  private readonly slowedGapMs: HostMemory<number>;
  private readonly robotsByOrigin: HostMemory<Promise<RobotsRules>>;
  /** Robots reads still running, with how many callers wait on each. */
  private readonly robotsInflight: Map<string, RobotsInflight> = new Map();
  /** Per host: how many 429/503 answers came in a row, when the last came, and until when the host is paused. */
  private readonly throttling = new Map<string, { strikes: number; struckAt: number; pausedUntil: number }>();
  private readonly settings: Required<PoliteFetcherOptions>;
  private lastSweepAt = 0;

  constructor(
    private readonly inner: Fetcher,
    options: PoliteFetcherOptions
  ) {
    this.settings = {
      minGapMs: 200,
      maxCrawlDelayMs: 10_000,
      maxRetries: 3,
      maxRetryWaitMs: 60_000,
      maxStatusWaitMs: MAX_STATUS_WAIT_MS,
      throttleAfter: THROTTLE_AFTER,
      throttleCooldownMs: THROTTLE_COOLDOWN_MS,
      sleep: defaultSleep,
      now: Date.now,
      ...options
    };
    const now = this.settings.now;
    this.lastRequestAt = new HostMemory(now);
    this.answeredHosts = new HostMemory(now);
    this.blockedHosts = new HostMemory(now);
    this.unresolvedHosts = new HostMemory(now);
    this.slowedGapMs = new HostMemory(now);
    this.robotsByOrigin = new HostMemory(now);
  }

  async get(url: string, options?: FetchOptions): Promise<FetchResponse> {
    let current = this.parse(url);
    options?.signal?.throwIfAborted();
    this.sweep();
    const redirects: string[] = [];
    const hopOptions = { ...options, followRedirect: () => false };

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const page = current;
      this.assertHostOpen(page.host, page.href);
      const rules = await this.robots(page.origin, options?.signal);
      if (!rules.isAllowed(page.href)) throw new FetchError('robots-disallowed', page.href);

      const response = await this.schedule(
        page.host,
        () => this.getWithRetries(page.href, hopOptions, page.host, rules.crawlDelayMs, false),
        options?.signal
      );
      const location = response.headers.location;
      if (response.status < 300 || response.status >= 400 || !location) return { ...response, redirects };

      const next = this.parse(location, page);
      if (options?.followRedirect?.(next.href) === false) return { ...response, redirects };

      redirects.push(page.href);
      current = next;
    }

    throw new FetchError('too-many-redirects', url, current.href);
  }

  /**
   * The robots.txt rules of an origin, read once per `HOST_MEMORY_MS`. A missing file allows everything; a server error
   * or a 429 that persists allows nothing. A read that failed is not kept, so the next request asks again. The shared
   * read ends when its last waiter leaves, so a caller that timed out does not keep the fetcher working for no one.
   */
  robots(origin: string, signal?: AbortSignal): Promise<RobotsRules> {
    if (signal?.aborted) return Promise.reject(signal.reason);

    const cached = this.robotsByOrigin.get(origin);
    if (cached) return cached;

    let inflight = this.robotsInflight.get(origin);
    if (!inflight) {
      const controller = new AbortController();
      const promise = this.readRobots(origin, controller.signal).then(
        (rules) => {
          this.robotsByOrigin.set(origin, Promise.resolve(rules));

          return rules;
        },
        (error: unknown) => {
          throw error;
        }
      );
      promise.catch(() => {
        if (this.robotsInflight.get(origin) === inflight) this.robotsInflight.delete(origin);
      });
      inflight = { controller, waiters: 0, promise };
      this.robotsInflight.set(origin, inflight);
    }

    if (signal?.aborted) return Promise.reject(signal.reason);

    let released = false;
    const release = () => {
      if (released) return;

      released = true;
      signal?.removeEventListener('abort', release);
      inflight.waiters -= 1;
      if (inflight.waiters <= 0) {
        if (this.robotsInflight.get(origin) === inflight) this.robotsInflight.delete(origin);

        inflight.controller.abort();
      }
    };
    inflight.waiters += 1;
    signal?.addEventListener('abort', release, { once: true });

    return untilAborted(inflight.promise, signal).finally(release);
  }

  private sweep(): void {
    const now = this.settings.now();
    if (now - this.lastSweepAt < SWEEP_EVERY_MS) return;

    this.lastSweepAt = now;
    for (const memory of [
      this.lastRequestAt,
      this.answeredHosts,
      this.blockedHosts,
      this.unresolvedHosts,
      this.slowedGapMs,
      this.robotsByOrigin
    ]) {
      memory.sweep();
    }
    for (const host of this.throttling.keys()) this.throttleState(host);
  }

  /** An http or https URL, resolved against `base` when it is relative. */
  private parse(url: string, base?: URL): URL {
    let parsed: URL;
    try {
      parsed = new URL(url, base);
    } catch {
      throw new FetchError('invalid-url', url);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new FetchError('invalid-url', url);

    return parsed;
  }

  private async readRobots(origin: string, signal?: AbortSignal): Promise<RobotsRules> {
    const robotsUrl = `${origin}/robots.txt`;
    const host = new URL(origin).host;

    for (let round = 0; ; round += 1) {
      let response: FetchResponse | undefined;
      let thrownPause: HostPause | null = null;
      try {
        response = await this.fetchRobotsFile(robotsUrl, signal);
      } catch (error: unknown) {
        signal?.throwIfAborted();

        const silent = error instanceof FetchError && error.reason === 'timeout';
        const pause = error instanceof FetchError && error.reason === 'rate-limited' ? (error.pause ?? null) : null;
        const blocked = error instanceof FetchError && error.reason === 'blocked';
        if (isPermanentFailure(error) || silent || blocked) throw error;

        if (pause) {
          if (pause.remainingMs > this.settings.throttleCooldownMs) {
            throw new FetchError('rate-limited', robotsUrl, `paused ${Math.ceil(pause.remainingMs / 1000)}s`, pause);
          }

          thrownPause = pause;
        }
      }
      if (response && response.status < 500 && response.status !== 429) {
        return response.status === 200
          ? parseRobots(robotsUrl, response.body, this.settings.productToken)
          : ALLOW_ALL_ROBOTS;
      }
      const pause = response?.hostPause ?? thrownPause;
      if (pause && pause.remainingMs > this.settings.throttleCooldownMs) {
        throw new FetchError('rate-limited', robotsUrl, `paused ${Math.ceil(pause.remainingMs / 1000)}s`, pause);
      }
      if (round >= ROBOTS_PATIENCE_MS.length) return DISALLOW_ALL_ROBOTS;

      await untilAborted(this.settings.sleep(Math.max(ROBOTS_PATIENCE_MS[round], pause?.remainingMs ?? 0)), signal);
    }
  }

  /**
   * Reads a robots.txt, following its redirects one hop at a time so each hop waits in its own host's queue and keeps
   * that host's gap and pause. The rules read at the end apply to the origin that was asked.
   */
  private async fetchRobotsFile(robotsUrl: string, signal?: AbortSignal): Promise<FetchResponse> {
    const hopOptions = { accept: 'text/plain', maxBytes: 512 * 1024, followRedirect: () => false };
    let current = this.parse(robotsUrl);

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const target = current;
      const response = await this.schedule(
        target.host,
        () => this.getWithRetries(target.href, { ...hopOptions, signal }, target.host, 0, true),
        signal
      );
      const location = response.headers.location;
      if (response.status < 300 || response.status >= 400 || !location) return response;

      current = this.parse(location, target);
    }

    throw new FetchError('too-many-redirects', robotsUrl, current.href);
  }

  /**
   * Each attempt, retries included, waits out the host's gap and counts as its latest request. Only a page's answer,
   * never robots.txt's, can be the slow refusal that blocks a host: RFC 9309 asks for patience with a failing robots.txt.
   */
  private async getWithRetries(
    url: string,
    options: FetchOptions | undefined,
    host: string,
    crawlDelayMs: number,
    isRobots: boolean
  ): Promise<FetchResponse> {
    const signal = options?.signal;
    const wait = (ms: number) => untilAborted(this.settings.sleep(ms), signal);
    let retriedLookup = false;
    for (let attempt = 0; ; attempt += 1) {
      signal?.throwIfAborted();
      let response: FetchResponse;
      await this.startAttempt(host, url, crawlDelayMs, signal);
      const startedAt = this.settings.now();
      try {
        response = await this.inner.get(url, options);
      } catch (error) {
        signal?.throwIfAborted();
        const lookupFailed = isPermanentFailure(error) && error.detail === 'ENOTFOUND';
        if (lookupFailed && retriedLookup) this.unresolvedHosts.set(host, true);
        if (lookupFailed && !retriedLookup && !this.unresolvedHosts.get(host)) {
          retriedLookup = true;
          await wait(DNS_RETRY_MS);
          continue;
        }

        const transient =
          error instanceof FetchError && TRANSIENT_FAILURES.has(error.reason) && !isPermanentFailure(error);
        if (!transient || attempt >= this.settings.maxRetries) throw error;

        await wait(Math.min(NETWORK_RETRY_MS * 2 ** attempt, this.settings.maxRetryWaitMs));
        continue;
      }
      if (!isRobots && this.isSlowRefusal(host, response, startedAt)) {
        this.blockedHosts.set(host, true);

        return { ...response, slowRefusal: true };
      }
      if (!RETRY_STATUSES.has(response.status)) {
        this.throttling.delete(host);

        return response;
      }

      this.slowDown(host);
      const requestedMs = this.retryAfterMs(response.headers['retry-after']);
      const waitMs = Math.min(requestedMs ?? 5000 * 2 ** attempt, this.settings.maxRetryWaitMs);
      const pause = this.strike(host, waitMs, requestedMs);
      if (pause) return { ...response, hostPause: pause };
      if (attempt >= this.settings.maxRetries) return response;

      await wait(waitMs);
    }
  }

  /** A host's first page answer that is a 429 with no `Retry-After`, after more than `SLOW_REFUSAL_MS`. */
  private isSlowRefusal(host: string, response: FetchResponse, startedAt: number): boolean {
    const firstAnswer = !this.answeredHosts.get(host);
    this.answeredHosts.set(host, true);

    return (
      firstAnswer &&
      response.status === 429 &&
      response.headers['retry-after'] === undefined &&
      this.settings.now() - startedAt > SLOW_REFUSAL_MS
    );
  }

  /** The host's throttling, forgotten once its pause has ended or, unpaused, `HOST_MEMORY_MS` after its last strike. */
  private throttleState(host: string) {
    const state = this.throttling.get(host);
    if (!state) return undefined;

    const now = this.settings.now();
    const expired = state.pausedUntil === 0 ? now - state.struckAt >= HOST_MEMORY_MS : state.pausedUntil <= now;
    if (!expired) return state;

    this.throttling.delete(host);

    return undefined;
  }

  /** The host's pause, or null when it may be read. */
  private currentPause(host: string): HostPause | null {
    const state = this.throttleState(host);
    if (!state || state.pausedUntil === 0) return null;

    return { untilMs: state.pausedUntil, remainingMs: state.pausedUntil - this.settings.now() };
  }

  /**
   * Records a 429/503: a short wait is retried, a long one or a second strike in a row pauses the host, for the
   * `Retry-After` it asked (at most `HOST_MEMORY_MS`), else for `waitMs` within its cooldown. Returns that pause, and then
   * the caller must not retry; null means it may.
   */
  private strike(host: string, waitMs: number, requestedMs: number | null): HostPause | null {
    const now = this.settings.now();
    const strikes = (this.throttleState(host)?.strikes ?? 0) + 1;
    const pause = (requestedMs ?? waitMs) > this.settings.maxStatusWaitMs || strikes >= this.settings.throttleAfter;
    if (!pause) {
      this.throttling.set(host, { strikes, struckAt: now, pausedUntil: 0 });

      return null;
    }

    const remainingMs =
      requestedMs === null
        ? Math.min(Math.max(waitMs, 1_000), this.settings.throttleCooldownMs)
        : Math.min(Math.max(requestedMs, 1_000), HOST_MEMORY_MS);
    const untilMs = now + remainingMs;
    this.throttling.set(host, { strikes, struckAt: now, pausedUntil: untilMs });

    return { untilMs, remainingMs };
  }

  private slowDown(host: string): void {
    const current = this.slowedGapMs.get(host);
    const next = current === undefined ? SLOWED_GAP_MS : current * 2;
    this.slowedGapMs.set(host, Math.min(next, this.settings.maxCrawlDelayMs));
  }

  /** The wait a `Retry-After` header asks for, in seconds or as an HTTP date; null when it is absent or unreadable. */
  private retryAfterMs(header: string | undefined): number | null {
    const value = header?.trim();
    if (!value) return null;

    const seconds = Number(value);
    if (Number.isFinite(seconds)) return seconds >= 0 ? seconds * 1000 : null;

    const date = Date.parse(value);

    return Number.isNaN(date) ? null : Math.max(0, date - this.settings.now());
  }

  private assertHostOpen(host: string, url: string): void {
    if (this.blockedHosts.get(host)) throw new FetchError('blocked', url);

    const pause = this.currentPause(host);
    if (pause) throw new FetchError('rate-limited', url, `paused ${Math.ceil(pause.remainingMs / 1000)}s`, pause);
  }

  /**
   * Waits until the host's gap has passed since its last request started, then records this request as its latest.
   * Throws `blocked` or `rate-limited` when the host was closed while this request waited.
   */
  private async startAttempt(host: string, url: string, crawlDelayMs: number, signal?: AbortSignal): Promise<void> {
    const gapMs = Math.max(
      this.settings.minGapMs,
      Math.min(crawlDelayMs, this.settings.maxCrawlDelayMs),
      this.slowedGapMs.get(host) ?? 0
    );
    const lastAt = this.lastRequestAt.get(host);
    const waitMs = lastAt === undefined ? 0 : gapMs - (this.settings.now() - lastAt);
    if (waitMs > 0) await untilAborted(this.settings.sleep(waitMs), signal);

    this.assertHostOpen(host, url);
    this.lastRequestAt.set(host, this.settings.now());
  }

  /** Runs `task` when the host's earlier requests are done; an aborted request leaves the queue. */
  private schedule<T>(host: string, task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const previous = this.hostQueues.get(host) ?? Promise.resolve();

    const run = previous.then(() => {
      signal?.throwIfAborted();

      return task();
    });

    const tail = run.then(
      () => undefined,
      () => undefined
    );
    this.hostQueues.set(host, tail);
    void tail.then(() => {
      if (this.hostQueues.get(host) === tail) this.hostQueues.delete(host);
    });

    return untilAborted(run, signal);
  }
}

export interface CreateFetcherOptions extends Omit<PoliteFetcherOptions, 'productToken'> {
  productToken?: string;
  version?: string;
  contactUrl?: string;
}

/** The default fetcher: public addresses only, polite per host, identified by a named user agent. */
export function createFetcher(options: CreateFetcherOptions = {}): PoliteFetcher {
  const productToken = options.productToken ?? 'ClassroomIO-CourseBuilder';
  const userAgent = `${productToken}/${options.version ?? '0.1'} (+${options.contactUrl ?? 'https://classroomio.com'})`;

  return new PoliteFetcher(createNodeFetcher(userAgent), { ...options, productToken });
}
