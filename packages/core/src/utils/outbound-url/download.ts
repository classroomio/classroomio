import http, { type IncomingHttpHeaders, type IncomingMessage } from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { Transform, type TransformCallback } from 'node:stream';

import { AppError } from '@cio/utils/errors';

import {
  assertOutboundUrlShape,
  createPinnedLookup,
  resolveOutboundTarget,
  type TOutboundUrlErrorReason,
  type TOutboundUrlPolicy
} from './guard';

/**
 * `blocked` and `invalid` mean the link may not be fetched at all; `unavailable` covers DNS, network,
 * TLS, redirect and timeout failures; `too_large` means the body passed the byte cap.
 */
export type TOutboundDownloadErrorKind = 'invalid' | 'blocked' | 'unavailable' | 'too_large';

export class OutboundDownloadError extends Error {
  readonly kind: TOutboundDownloadErrorKind;

  constructor(kind: TOutboundDownloadErrorKind, message: string) {
    super(message);
    this.name = 'OutboundDownloadError';
    this.kind = kind;
  }
}

export type TGuardedDownloadOptions = {
  policy: TOutboundUrlPolicy;
  /** Starts every URL error message, e.g. `Link`. */
  subject: string;
  userAgent: string;
  /** How long the link has to answer, counting DNS and every redirect. */
  openTimeoutMs: number;
  /** How long the source may stay silent while its body is being read. */
  idleTimeoutMs: number;
  maxRedirects?: number;
};

export type TGuardedDownload = {
  status: number;
  headers: IncomingHttpHeaders;
  /** The URL that answered, after redirects. */
  finalUrl: string;
  body: IncomingMessage;
  abort: () => void;
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const DEFAULT_MAX_REDIRECTS = 5;
const PUBLIC_PORTS = [443] as const;

function toDownloadErrorKind(reason: TOutboundUrlErrorReason): TOutboundDownloadErrorKind {
  return reason === 'unresolved' ? 'unavailable' : reason;
}

function createDownloadRules(options: Pick<TGuardedDownloadOptions, 'policy' | 'subject'>) {
  return {
    subject: options.subject,
    allowedPorts: options.policy.allowPrivateNetworks ? undefined : PUBLIC_PORTS,
    createError: (message: string, reason: TOutboundUrlErrorReason) =>
      new OutboundDownloadError(toDownloadErrorKind(reason), message)
  };
}

/**
 * Validates a download link with the same rules {@link openGuardedDownload} applies, without connecting,
 * so a caller can report a policy rejection before its own checks.
 * @throws OutboundDownloadError
 */
export function assertDownloadUrlShape(
  rawUrl: string,
  options: Pick<TGuardedDownloadOptions, 'policy' | 'subject'>
): URL {
  return assertOutboundUrlShape(rawUrl, options.policy, createDownloadRules(options));
}

/** Rejects with `createError()` when `promise` has not settled by `deadlineAt`. */
async function beforeDeadline<T>(promise: Promise<T>, deadlineAt: number, createError: () => Error): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(createError()), Math.max(0, deadlineAt - Date.now()));
  });

  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

function requestOnce(
  url: URL,
  options: TGuardedDownloadOptions,
  target: { address: string; family: number },
  deadlineAt: number
) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const request = transport.request(url, {
      method: 'GET',
      agent: false,
      lookup: createPinnedLookup(target),
      ...(url.protocol === 'https:' && !isIP(hostname) ? { servername: hostname } : {}),
      headers: { 'User-Agent': options.userAgent, Accept: '*/*', 'Accept-Encoding': 'identity' }
    });

    const openTimer = setTimeout(
      () => request.destroy(createOpenTimeoutError(options.subject)),
      Math.max(0, deadlineAt - Date.now())
    );

    request.on('response', (response) => {
      clearTimeout(openTimer);
      failWhenIdle(response, options);
      resolve(response);
    });

    request.on('error', (error) => {
      clearTimeout(openTimer);
      reject(
        error instanceof OutboundDownloadError
          ? error
          : new OutboundDownloadError('unavailable', `${options.subject} could not be reached`)
      );
    });

    request.end();
  });
}

/**
 * Fails the body when the source sends nothing for `idleTimeoutMs`. Unread data or a paused reader means the
 * reader is the slow side, such as while a part uploads to storage, so that time is not counted as silence.
 */
function failWhenIdle(response: IncomingMessage, options: TGuardedDownloadOptions): void {
  const { socket } = response;
  let readerPaused = false;
  const onPause = () => {
    readerPaused = true;
    socket.setTimeout(0);
  };
  const onResume = () => {
    readerPaused = false;
    if (!response.destroyed) socket.setTimeout(options.idleTimeoutMs);
  };

  response.on('pause', onPause);
  response.on('resume', onResume);
  response.on('close', () => socket.setTimeout(0));

  socket.setTimeout(options.idleTimeoutMs);
  socket.on('timeout', () => {
    if (readerPaused) return;

    if (response.readableLength > 0) {
      socket.setTimeout(options.idleTimeoutMs);
      return;
    }

    response.destroy(new OutboundDownloadError('unavailable', `${options.subject} stopped sending data`));
  });
}

function createOpenTimeoutError(subject: string): OutboundDownloadError {
  return new OutboundDownloadError('unavailable', `${subject} did not answer in time`);
}

function resolveRedirect(location: string, from: URL, subject: string): string {
  try {
    return new URL(location, from).toString();
  } catch {
    throw new OutboundDownloadError('unavailable', `${subject} redirected to an address that is not valid`);
  }
}

/**
 * Opens a GET for a caller-supplied link without letting it reach a private or internal address.
 * Every hop, redirects included, is shape-checked and DNS-pinned to a vetted address. Links must use
 * port 443 unless the policy allows private networks, where any port is accepted. No cookies or
 * credentials are sent. The caller reads or aborts the body; nothing is buffered here.
 * @throws OutboundDownloadError
 */
export async function openGuardedDownload(rawUrl: string, options: TGuardedDownloadOptions): Promise<TGuardedDownload> {
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const deadlineAt = Date.now() + options.openTimeoutMs;
  const rules = createDownloadRules(options);
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const url = assertOutboundUrlShape(currentUrl, options.policy, rules);
    const resolution = resolveOutboundTarget(url, options.policy, rules);
    const target = await beforeDeadline(resolution, deadlineAt, () => createOpenTimeoutError(options.subject));
    const response = await requestOnce(url, options, target, deadlineAt);
    const status = response.statusCode ?? 0;
    const location = response.headers.location;

    if (!REDIRECT_STATUSES.has(status) || !location) {
      return {
        status,
        headers: response.headers,
        finalUrl: url.toString(),
        body: response,
        abort: () => response.destroy()
      };
    }

    response.destroy();
    currentUrl = resolveRedirect(location, url, options.subject);
  }

  throw new OutboundDownloadError('unavailable', `${options.subject} redirected too many times`);
}

/**
 * The error to report when reading a body fails part way. Node reports a dropped connection as a bare
 * `aborted` or a socket error, which becomes `unavailable`; an error this code raised itself is kept.
 */
export function toBodyReadError(error: Error, subject: string): Error {
  if (error instanceof OutboundDownloadError || error instanceof AppError) return error;

  return new OutboundDownloadError('unavailable', `${subject} closed the connection before the file finished`);
}

/**
 * A pass-through stream that fails with `too_large` as soon as more than `maxBytes` flow through it.
 * `bytes` reports how many have passed so far.
 */
export class ByteLimitStream extends Transform {
  bytes = 0;

  constructor(
    private readonly maxBytes: number,
    private readonly subject: string
  ) {
    super();
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    this.bytes += chunk.length;

    if (this.bytes > this.maxBytes) {
      callback(new OutboundDownloadError('too_large', `${this.subject} is larger than the maximum file size`));
      return;
    }

    callback(null, chunk);
  }
}
