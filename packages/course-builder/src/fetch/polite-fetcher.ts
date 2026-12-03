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
 * throttles twice in a row, is paused for its cooldown instead: its requests fail at once as `rate-limited`, carrying
 * the pause, so none holds the host's queue for the wait and the site is left alone. The reader waits the pause out and
 * queues those pages again; a source throttled too many separate times keeps what it read and reports the rest.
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
 * address guard. robots.txt reads follow their own redirects in the inner fetcher.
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
  /** Per host: how many 429/503 answers came in a row, and until when the host is paused. */
  private readonly throttling = new Map<string, { strikes: number; pausedUntil: number }>();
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
      const rules = await untilAborted(this.robots(page.origin), options?.signal);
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
   * or a 429 that persists allows nothing. A read that failed is not kept, so the next request asks again.
   */
  robots(origin: string): Promise<RobotsRules> {
    const cached = this.robotsByOrigin.get(origin);
    if (cached) return cached;

    const pending = this.readRobots(origin);
    this.robotsByOrigin.set(origin, pending);
    pending.catch(() => this.robotsByOrigin.delete(origin, pending));

    return pending;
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
    for (const host of this.throttling.keys()) this.currentPause(host);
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

  private async readRobots(origin: string): Promise<RobotsRules> {
    const robotsUrl = `${origin}/robots.txt`;
    const host = new URL(origin).host;

    for (let round = 0; ; round += 1) {
      const response = await this.schedule(host, () =>
        this.getWithRetries(robotsUrl, { accept: 'text/plain', maxBytes: 512 * 1024 }, host, 0, true)
      ).catch((error: unknown) => {
        const silent = error instanceof FetchError && error.reason === 'timeout';
        const hostClosed =
          error instanceof FetchError && (error.reason === 'rate-limited' || error.reason === 'blocked');
        if (isPermanentFailure(error) || silent || hostClosed) throw error;

        return null;
      });
      if (response && response.status < 500 && response.status !== 429) {
        return response.status === 200
          ? parseRobots(robotsUrl, response.body, this.settings.productToken)
          : ALLOW_ALL_ROBOTS;
      }
      if (round >= ROBOTS_PATIENCE_MS.length) return DISALLOW_ALL_ROBOTS;

      await this.settings.sleep(ROBOTS_PATIENCE_MS[round]);
    }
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
      const waitMs = this.retryWaitMs(response, attempt);
      const pause = this.strike(host, waitMs);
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

  /** The host's pause, or null when it may be read. */
  private currentPause(host: string): HostPause | null {
    const state = this.throttling.get(host);
    if (!state || state.pausedUntil === 0) return null;

    const remainingMs = state.pausedUntil - this.settings.now();
    if (remainingMs <= 0) {
      this.throttling.delete(host);

      return null;
    }

    return { untilMs: state.pausedUntil, remainingMs };
  }

  /**
   * Records a 429/503: a short wait is retried, a long one or a second strike in a row pauses the host for its cooldown.
   * Returns that pause, and then the caller must not retry; null means it may.
   */
  private strike(host: string, waitMs: number): HostPause | null {
    const strikes = (this.throttling.get(host)?.strikes ?? 0) + 1;
    const pause = waitMs > this.settings.maxStatusWaitMs || strikes >= this.settings.throttleAfter;
    if (!pause) {
      this.throttling.set(host, { strikes, pausedUntil: 0 });

      return null;
    }

    const remainingMs = Math.min(Math.max(waitMs, 1_000), this.settings.throttleCooldownMs);
    const untilMs = this.settings.now() + remainingMs;
    this.throttling.set(host, { strikes, pausedUntil: untilMs });

    return { untilMs, remainingMs };
  }

  private slowDown(host: string): void {
    const current = this.slowedGapMs.get(host);
    const next = current === undefined ? SLOWED_GAP_MS : current * 2;
    this.slowedGapMs.set(host, Math.min(next, this.settings.maxCrawlDelayMs));
  }

  private retryWaitMs(response: FetchResponse, attempt: number): number {
    const requestedMs = this.retryAfterMs(response.headers['retry-after']);
    const wait = requestedMs ?? 5000 * 2 ** attempt;

    return Math.min(wait, this.settings.maxRetryWaitMs);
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
