import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import type { IncomingHttpHeaders } from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { createPinnedLookup } from '../webhook/send';
import { isPrivateAddress } from '../webhook/url-guard';
import { MEDIA_SNIFF_BYTES, sniffMediaType, type TSniffMediaKind } from './media-sniff';

export type TRemoteMediaErrorCode =
  | 'URL_NOT_ALLOWED'
  | 'HOST_NOT_ALLOWED'
  | 'DNS_FAILED'
  | 'TOO_MANY_REDIRECTS'
  | 'HTTP_STATUS'
  | 'TOO_LARGE'
  | 'WRONG_TYPE'
  | 'CHECKSUM_MISMATCH'
  | 'TIMEOUT'
  | 'NETWORK';

/** A fetch that was refused or failed; the message is safe to show and never contains the URL. */
export class RemoteMediaError extends Error {
  constructor(
    readonly code: TRemoteMediaErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'RemoteMediaError';
  }
}

export type TRemoteTarget = { url: URL; address: string; family: 4 | 6 };
export type TRemoteResponse = { status: number; headers: IncomingHttpHeaders; body: Readable };

export type TRemoteMediaDeps = {
  resolve: (hostname: string) => Promise<{ address: string; family: number }[]>;
  open: (target: TRemoteTarget, signal: AbortSignal) => Promise<TRemoteResponse>;
};

export type TFetchedRemoteMedia = {
  filePath: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  dispose: () => Promise<void>;
};

const MAX_REDIRECTS = 5;
const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const BLOCKED_HOSTNAMES = new Set(['localhost', 'metadata.google.internal']);
const BLOCKED_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal'];

function bareHostname(url: URL) {
  return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

/** https on the default port, no credentials, and not a local or private host. */
export function parseRemoteMediaUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new RemoteMediaError('URL_NOT_ALLOWED', 'the link is not a valid URL');
  }

  if (url.protocol !== 'https:') throw new RemoteMediaError('URL_NOT_ALLOWED', 'only https links are copied');
  if (url.port && url.port !== '443')
    throw new RemoteMediaError('URL_NOT_ALLOWED', 'only the default https port is allowed');
  if (url.username || url.password)
    throw new RemoteMediaError('URL_NOT_ALLOWED', 'links with credentials are not copied');

  const hostname = bareHostname(url);
  if (BLOCKED_HOSTNAMES.has(hostname) || BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    throw new RemoteMediaError('HOST_NOT_ALLOWED', 'the link points to a local or internal host');
  }
  if (isIP(hostname) && isPrivateAddress(hostname)) {
    throw new RemoteMediaError('HOST_NOT_ALLOWED', 'the link points to a private network address');
  }

  return url;
}

/** Every DNS answer must be public; the connection is then pinned to one of them. */
async function resolveTarget(url: URL, deps: TRemoteMediaDeps): Promise<TRemoteTarget> {
  const hostname = bareHostname(url);
  const literal = isIP(hostname);
  if (literal) {
    if (isPrivateAddress(hostname)) {
      throw new RemoteMediaError('HOST_NOT_ALLOWED', 'the link points to a private network address');
    }
    return { url, address: hostname, family: literal as 4 | 6 };
  }

  let answers: { address: string; family: number }[];
  try {
    answers = await deps.resolve(hostname);
  } catch {
    throw new RemoteMediaError('DNS_FAILED', 'the host could not be resolved');
  }
  if (answers.length === 0) throw new RemoteMediaError('DNS_FAILED', 'the host could not be resolved');
  if (answers.some((answer) => isPrivateAddress(answer.address))) {
    throw new RemoteMediaError('HOST_NOT_ALLOWED', 'the host resolves to a private network address');
  }

  return { url, address: answers[0]!.address, family: answers[0]!.family === 6 ? 6 : 4 };
}

function openHttps(target: TRemoteTarget, signal: AbortSignal): Promise<TRemoteResponse> {
  const hostname = bareHostname(target.url);

  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        host: hostname,
        port: 443,
        path: `${target.url.pathname}${target.url.search}`,
        method: 'GET',
        headers: { 'User-Agent': 'ClassroomIO-Migration/1.0', Accept: '*/*', 'Accept-Encoding': 'identity' },
        ...(isIP(hostname) ? {} : { servername: hostname }),
        lookup: createPinnedLookup(target),
        signal
      },
      (response) => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: response })
    );
    request.on('error', reject);
    request.end();
  });
}

export const defaultRemoteMediaDeps: TRemoteMediaDeps = {
  resolve: (hostname) => lookup(hostname, { all: true, verbatim: true }),
  open: openHttps
};

function fileNameOf(url: URL, kind: TSniffMediaKind) {
  const last = url.pathname.split('/').filter(Boolean).pop() ?? '';
  let decoded = last;
  try {
    decoded = decodeURIComponent(last);
  } catch {
    // keep the raw segment
  }
  const cleaned = decoded
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^[-.]+/, '')
    .slice(-100);

  return cleaned || kind;
}

function megabytes(bytes: number) {
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}

async function saveBody(
  response: TRemoteResponse,
  url: URL,
  options: { kind: TSniffMediaKind; maxBytes: number; sha256?: string },
  signal: AbortSignal
): Promise<TFetchedRemoteMedia> {
  const filePath = path.join(tmpdir(), `cio-media-${randomUUID()}`);
  const dispose = () => rm(filePath, { force: true });
  const hash = createHash('sha256');
  const head: Buffer[] = [];
  let headBytes = 0;
  let byteSize = 0;

  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      byteSize += chunk.length;
      if (byteSize > options.maxBytes) {
        callback(new RemoteMediaError('TOO_LARGE', `the file is larger than ${megabytes(options.maxBytes)}`));
        return;
      }
      if (headBytes < MEDIA_SNIFF_BYTES) {
        head.push(chunk.subarray(0, MEDIA_SNIFF_BYTES - headBytes));
        headBytes += Math.min(chunk.length, MEDIA_SNIFF_BYTES - headBytes);
      }
      hash.update(chunk);
      callback(null, chunk);
    }
  });

  try {
    await pipeline(response.body, meter, createWriteStream(filePath), { signal });

    const fileName = fileNameOf(url, options.kind);
    const declaredType = typeof response.headers['content-type'] === 'string' ? response.headers['content-type'] : '';
    const mimeType = sniffMediaType(Buffer.concat(head), options.kind, { declaredType, fileName });
    if (!mimeType) throw new RemoteMediaError('WRONG_TYPE', `the file is not a supported ${options.kind}`);

    const sha256 = hash.digest('hex');
    if (options.sha256 && options.sha256 !== sha256) {
      throw new RemoteMediaError('CHECKSUM_MISMATCH', 'the file does not match its sha256');
    }

    return { filePath, fileName, mimeType, byteSize, sha256, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

/**
 * DNS and the response headers must arrive within the connect limit, and before the total limit ends; the body
 * then has what is left of the total limit.
 */
async function connectWithin(url: URL, deps: TRemoteMediaDeps, controller: AbortController, timeoutMs: number) {
  const tookTooLong = () => new RemoteMediaError('TIMEOUT', 'the download took too long');
  let timer: NodeJS.Timeout | undefined;
  let onAbort = () => {};
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new RemoteMediaError('TIMEOUT', 'the server did not answer in time'));
      controller.abort();
    }, timeoutMs);
    onAbort = () => reject(tookTooLong());
    if (controller.signal.aborted) onAbort();
    else controller.signal.addEventListener('abort', onAbort, { once: true });
  });

  try {
    return await Promise.race([
      resolveTarget(url, deps).then((target) => {
        if (controller.signal.aborted) throw tookTooLong();
        return deps.open(target, controller.signal);
      }),
      deadline
    ]);
  } finally {
    clearTimeout(timer);
    controller.signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Downloads one media file for a migration, the only way a migration reads a URL from the server.
 * https only; every hop's host is resolved and refused if any address is private, and the connection is
 * pinned to the vetted address so DNS cannot change between the check and the request. The body streams to
 * a temporary file with the size cap enforced as it arrives, and the type is proven from the bytes.
 * The caller must call `dispose` once the file is stored.
 */
export async function fetchRemoteMedia(
  rawUrl: string,
  options: { kind: TSniffMediaKind; maxBytes: number; sha256?: string; timeoutMs: number; connectTimeoutMs?: number },
  deps: TRemoteMediaDeps = defaultRemoteMediaDeps
): Promise<TFetchedRemoteMedia> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    let url = parseRemoteMediaUrl(rawUrl);
    for (let hop = 0; ; hop += 1) {
      const response = await connectWithin(
        url,
        deps,
        controller,
        options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS
      );

      if (REDIRECT_STATUSES.has(response.status)) {
        response.body.destroy();
        const location = response.headers.location;
        if (!location) throw new RemoteMediaError('HTTP_STATUS', 'the server sent a redirect without a location');
        if (hop >= MAX_REDIRECTS) throw new RemoteMediaError('TOO_MANY_REDIRECTS', 'the link redirects too many times');
        url = parseRemoteMediaUrl(new URL(location, url).href);
        continue;
      }

      if (response.status < 200 || response.status >= 300) {
        response.body.destroy();
        throw new RemoteMediaError('HTTP_STATUS', `the server answered ${response.status}`);
      }

      const declaredLength = Number(response.headers['content-length']);
      if (Number.isFinite(declaredLength) && declaredLength > options.maxBytes) {
        response.body.destroy();
        throw new RemoteMediaError('TOO_LARGE', `the file is larger than ${megabytes(options.maxBytes)}`);
      }

      return await saveBody(response, url, options, controller.signal);
    }
  } catch (error) {
    if (error instanceof RemoteMediaError) throw error;
    if (controller.signal.aborted) throw new RemoteMediaError('TIMEOUT', 'the download took too long');

    throw new RemoteMediaError('NETWORK', 'the download failed');
  } finally {
    clearTimeout(timer);
  }
}
