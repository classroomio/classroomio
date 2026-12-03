export interface FetchOptions {
  accept?: string;
  maxBytes?: number;
  /** Keep the body as bytes in `bytes` (images) instead of decoding it to text. */
  binary?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  /**
   * Asked with the target of each HTTP redirect before it is requested. False returns the redirect answer itself, its
   * `location` header unfollowed.
   */
  followRedirect?: (url: string) => boolean;
}

export interface FetchResponse {
  /** The URL that answered, after HTTP redirects. */
  url: string;
  status: number;
  /** Header names are lower case. */
  headers: Record<string, string>;
  body: string;
  /** The raw body, only when the request asked for `binary`. */
  bytes?: Buffer;
  /** Every URL visited before `url`, in order. */
  redirects: string[];
  truncated: boolean;
  /** The host's first answer was a slow 429 with no `Retry-After`: a block, not a rate limit. */
  slowRefusal?: boolean;
  /** Set when this answer paused its host. */
  hostPause?: HostPause;
}

/** A pause the fetcher put on a host after it throttled: `untilMs` (the fetcher's clock) names the episode. */
export interface HostPause {
  untilMs: number;
  remainingMs: number;
}

export interface Fetcher {
  get(url: string, options?: FetchOptions): Promise<FetchResponse>;
}

export const FETCH_FAILURES = [
  'invalid-url',
  'blocked-address',
  'unreachable',
  'timeout',
  'too-many-redirects',
  'robots-disallowed',
  /** The host answered 429 or 503 and is paused for the rest of its cooldown: requests fail at once, unread. */
  'rate-limited',
  /** The host's first answer was a slow 429 with no `Retry-After`: it blocks us, so it is left alone for a while. */
  'blocked'
] as const;

export type FetchFailure = (typeof FETCH_FAILURES)[number];

export class FetchError extends Error {
  constructor(
    readonly reason: FetchFailure,
    readonly url: string,
    readonly detail?: string,
    /** For `rate-limited`: the host's current pause. */
    readonly pause?: HostPause
  ) {
    super(`${reason}: ${url}${detail ? ` (${detail})` : ''}`);
    this.name = 'FetchError';
  }
}
