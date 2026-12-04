import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import type { Transform } from 'node:stream';
import zlib from 'node:zlib';

import { isPrivateAddress } from './private-address';
import { FetchError, type FetchOptions, type FetchResponse, type Fetcher } from './types';

const MAX_REDIRECTS = 5;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 30_000;

interface Hop {
  status: number;
  headers: Record<string, string>;
  body: string;
  bytes?: Buffer;
  truncated: boolean;
}

const TRANSIENT_DNS_ERRORS = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ETIMEOUT', 'ESERVFAIL']);

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number
) => void;

type Resolver = (
  hostname: string,
  options: dns.LookupAllOptions,
  callback: (error: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void
) => void;

export interface GuardedLookupOptions {
  resolve?: Resolver;
  retryDelaysMs?: number[];
  cacheMs?: number;
  now?: () => number;
}

/**
 * A DNS lookup that refuses private addresses on every answer, retries transient resolver failures, and remembers a
 * host's addresses briefly, so a resolver hiccup never loses a page and a large read does not resolve the same host
 * thousands of times.
 */
export function createGuardedLookup(options: GuardedLookupOptions = {}) {
  const resolve = options.resolve ?? (dns.lookup as unknown as Resolver);
  const retryDelaysMs = options.retryDelaysMs ?? [500, 1_500];
  const cacheMs = options.cacheMs ?? 60_000;
  const now = options.now ?? Date.now;
  const cache = new Map<string, { addresses: dns.LookupAddress[]; at: number }>();

  const resolveWithRetries = (
    hostname: string,
    lookupOptions: dns.LookupOptions & { signal?: AbortSignal },
    attempt: number,
    done: (error: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void
  ) => {
    const { signal, ...dnsOptions } = lookupOptions;
    resolve(hostname, { ...dnsOptions, all: true }, (error, addresses) => {
      const transient = error && TRANSIENT_DNS_ERRORS.has(error.code ?? '');
      if (transient && attempt < retryDelaysMs.length) {
        if (signal?.aborted) return;

        const retry = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolveWithRetries(hostname, lookupOptions, attempt + 1, done);
        }, retryDelaysMs[attempt]);
        const onAbort = () => clearTimeout(retry);
        signal?.addEventListener('abort', onAbort, { once: true });

        return;
      }

      done(error, addresses ?? []);
    });
  };

  return function guardedLookup(
    hostname: string,
    lookupOptions: dns.LookupOptions & { signal?: AbortSignal },
    callback: LookupCallback
  ): void {
    const key = `${hostname}|${lookupOptions.family ?? 0}`;
    const answer = (addresses: dns.LookupAddress[]) => {
      const blocked = addresses.some((entry) => isPrivateAddress(entry.address));
      if (blocked || addresses.length === 0) {
        const blockedError = new Error('Address is not allowed') as NodeJS.ErrnoException;
        blockedError.code = 'EBLOCKED';

        return callback(blockedError, '', 4);
      }

      if (lookupOptions.all) return callback(null, addresses);

      return callback(null, addresses[0].address, addresses[0].family);
    };

    const cached = cache.get(key);
    if (cached && now() - cached.at < cacheMs) {
      process.nextTick(() => answer(cached.addresses));
      return;
    }

    resolveWithRetries(hostname, lookupOptions, 0, (error, addresses) => {
      if (error) return callback(error, '', 4);

      for (const [cachedKey, entry] of cache) {
        if (now() - entry.at >= cacheMs) cache.delete(cachedKey);
      }
      cache.set(key, { addresses, at: now() });
      answer(addresses);
    });
  };
}

const guardedLookup = createGuardedLookup();

/** The shared guarded lookup with the request's cancellation carried through, so an aborted request stops
 * scheduling DNS retries. Node is given no signal of its own: its teardown already rejects the request. */
function abortableLookup(signal: AbortSignal | undefined) {
  return (hostname: string, lookupOptions: dns.LookupOptions, callback: LookupCallback): void =>
    guardedLookup(hostname, { ...lookupOptions, signal }, callback);
}
const agentOptions = { keepAlive: true, scheduling: 'lifo', timeout: 5_000 } as const;
const guardedHttpAgent = new http.Agent(agentOptions);
const guardedHttpsAgent = new https.Agent(agentOptions);

function assertPublicHttpUrl(rawUrl: string, base?: URL): URL {
  let parsed: URL;

  try {
    parsed = new URL(rawUrl, base);
  } catch {
    throw new FetchError('invalid-url', rawUrl);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new FetchError('invalid-url', rawUrl);

  const bareHost = parsed.hostname.replace(/^\[|\]$/g, '');
  if (parsed.username || parsed.password || isIP(bareHost) !== 0) throw new FetchError('blocked-address', rawUrl);

  return parsed;
}

function flattenHeaders(raw: http.IncomingHttpHeaders): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(', ') : value;
  }

  return headers;
}

function decoderFor(encoding: string): Transform | null {
  if (encoding === 'gzip' || encoding === 'x-gzip') return zlib.createGunzip();
  if (encoding === 'deflate') return zlib.createInflate();
  if (encoding === 'br') return zlib.createBrotliDecompress();

  return null;
}

function requestOnce(
  url: URL,
  userAgent: string,
  options: Required<Omit<FetchOptions, 'signal' | 'followRedirect'>>,
  signal?: AbortSignal
) {
  return new Promise<Hop>((settle, fail) => {
    if (signal?.aborted) return fail(signal.reason);

    const resolve = (hop: Hop) => {
      clearTimeout(deadline);
      signal?.removeEventListener('abort', onAbort);
      settle(hop);
    };
    const reject = (error: unknown) => {
      clearTimeout(deadline);
      signal?.removeEventListener('abort', onAbort);
      fail(error);
    };
    const onAbort = () => reject(signal?.reason);
    const isHttps = url.protocol === 'https:';
    const transport = isHttps ? https : http;
    const requestDeadline = new AbortController();
    const lookupSignal = signal ? AbortSignal.any([signal, requestDeadline.signal]) : requestDeadline.signal;
    const request = transport.request(url, {
      method: 'GET',
      agent: isHttps ? guardedHttpsAgent : guardedHttpAgent,
      lookup: abortableLookup(lookupSignal),
      signal,
      headers: { accept: options.accept, 'accept-encoding': 'gzip, deflate, br', 'user-agent': userAgent }
    });

    const deadline = setTimeout(() => {
      const timedOut = new FetchError('timeout', url.href);
      reject(timedOut);
      requestDeadline.abort(timedOut);
      request.destroy(timedOut);
    }, options.timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    request.on('error', (error: NodeJS.ErrnoException) => {
      if (signal?.aborted) return reject(signal.reason);
      if (error instanceof FetchError) return reject(error);
      if (error.code === 'EBLOCKED') return reject(new FetchError('blocked-address', url.href));

      reject(new FetchError('unreachable', url.href, error.code ?? error.message));
    });

    request.on('response', (response) => {
      const status = response.statusCode ?? 0;
      const headers = flattenHeaders(response.headers);

      if (status >= 300 && status < 400) {
        response.destroy();

        return resolve({ status, headers, body: '', truncated: false });
      }

      const decoder = decoderFor((headers['content-encoding'] ?? '').trim().toLowerCase());
      const failBody = (error: Error) => {
        decoder?.destroy();
        response.destroy();
        reject(signal?.aborted ? signal.reason : new FetchError('unreachable', url.href, error.message));
      };
      const stream: NodeJS.ReadableStream = decoder ? response.pipe(decoder) : response;
      if (decoder) response.on('error', failBody);
      const chunks: Buffer[] = [];
      let bytes = 0;
      let truncated = false;
      response.on('close', () => {
        if (!response.complete && !truncated) failBody(new Error('connection closed before the body ended'));
      });

      const finish = () => {
        const raw = Buffer.concat(chunks);
        resolve(
          options.binary
            ? { status, headers, body: '', bytes: raw, truncated }
            : { status, headers, body: raw.toString('utf8'), truncated }
        );
      };

      stream.on('data', (chunk: Buffer) => {
        if (truncated) return;

        const room = options.maxBytes - bytes;
        bytes += chunk.byteLength;
        if (chunk.byteLength <= room) {
          chunks.push(chunk);
          return;
        }

        chunks.push(chunk.subarray(0, room));
        truncated = true;
        response.destroy();
        decoder?.destroy();
        finish();
      });
      stream.on('end', finish);
      stream.on('error', failBody);
    });

    request.end();
  });
}

/**
 * A fetcher for public web pages only. Every connection, including each redirect hop, is checked against private
 * address ranges when it connects. Follows at most 5 redirects, each only when `followRedirect` allows it, and
 * decompresses gzip, deflate and brotli bodies.
 */
export function createNodeFetcher(userAgent: string): Fetcher {
  return {
    async get(rawUrl: string, options: FetchOptions = {}): Promise<FetchResponse> {
      const settings = {
        accept: options.accept ?? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        maxBytes: options.maxBytes ?? DEFAULT_MAX_BYTES,
        binary: options.binary ?? false,
        timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS
      };
      const redirects: string[] = [];
      let current = assertPublicHttpUrl(rawUrl);

      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const response = await requestOnce(current, userAgent, settings, options.signal);
        const location = response.headers.location;

        if (response.status >= 300 && response.status < 400 && location) {
          const next = assertPublicHttpUrl(location, current);
          if (options.followRedirect?.(next.href) === false) return { url: current.href, redirects, ...response };

          redirects.push(current.href);
          current = next;
          continue;
        }

        return { url: current.href, redirects, ...response };
      }

      throw new FetchError('too-many-redirects', rawUrl, current.href);
    }
  };
}
