import { Readable } from 'node:stream';

import { openGuardedDownload, OutboundDownloadError } from '../../utils/outbound-url/download';
import { getVideoImportUrlPolicy } from '../assets/video-import';
import { fileNameFor } from './html';
import type { KbSourceDownloadResult } from './types';

export type KbSourceFetch = typeof fetch;

export class KbSourceHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string
  ) {
    super(message);
  }
}

export class KbSourceAuthError extends Error {}

interface ThrottledClientOptions {
  fetchImpl?: KbSourceFetch;
  minIntervalMs: number;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Spaces requests to stay under a provider's rate limit and waits out `Retry-After` on 429 and 503.
 */
export function createThrottledFetch(options: ThrottledClientOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const maxRetries = options.maxRetries ?? 5;
  let nextSlot = 0;

  return async function throttledFetch(url: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      const now = Date.now();
      const wait = Math.max(0, nextSlot - now);
      nextSlot = Math.max(now, nextSlot) + options.minIntervalMs;
      if (wait > 0) await sleep(wait);

      const response = await fetchImpl(url, init);
      const retryable = response.status === 429 || response.status === 503;
      if (!retryable || attempt >= maxRetries) return response;

      const retryAfterSeconds = Number(response.headers.get('retry-after'));
      const backoffMs =
        Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : 2 ** attempt * 1000;
      await sleep(Math.min(backoffMs, 120_000));
    }
  };
}

/**
 * Reads a JSON response, turning 401/403 into {@link KbSourceAuthError} and other failures into {@link KbSourceHttpError}.
 */
export async function readJson<T>(response: Response, context: string): Promise<T> {
  if (response.status === 401) {
    throw new KbSourceAuthError(`${context}: access was revoked or expired`);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new KbSourceHttpError(`${context} failed with ${response.status}`, response.status, body.slice(0, 500));
  }

  return (await response.json()) as T;
}

/** The largest file a source may hand us; images have a lower limit checked after download. */
export const KB_SOURCE_MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;

const DOWNLOAD_OPEN_TIMEOUT_MS = 30_000;
const DOWNLOAD_IDLE_TIMEOUT_MS = 30_000;

/**
 * Fetches a link taken from page content (a Notion file or an external image) without letting it reach a
 * private or internal address. Every hop is checked by {@link openGuardedDownload}.
 */
export const guardedKbSourceFetch: KbSourceFetch = async (input) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const policy = getVideoImportUrlPolicy();

  try {
    const download = await openGuardedDownload(url, {
      policy,
      subject: 'Source file',
      userAgent: 'ClassroomIO-KB-Sources/1.0',
      openTimeoutMs: DOWNLOAD_OPEN_TIMEOUT_MS,
      idleTimeoutMs: DOWNLOAD_IDLE_TIMEOUT_MS
    });
    const headers = new Headers();
    for (const [name, value] of Object.entries(download.headers)) {
      if (typeof value === 'string') headers.set(name, value);
    }
    const body = Readable.toWeb(download.body) as ReadableStream<Uint8Array>;

    return new Response(body, { status: download.status, headers });
  } catch (error) {
    if (error instanceof OutboundDownloadError) return new Response(null, { status: 502 });

    throw error;
  }
};

/**
 * Reads a download into memory, stopping as soon as it passes {@link KB_SOURCE_MAX_DOWNLOAD_BYTES}.
 */
export async function readKbSourceDownload(response: Response, fallbackName: string): Promise<KbSourceDownloadResult> {
  if (!response.ok) return null;

  const declaredBytes = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredBytes) && declaredBytes > KB_SOURCE_MAX_DOWNLOAD_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    return 'too_large';
  }

  const contentType = response.headers.get('content-type')?.split(';')[0]?.trim() || 'application/octet-stream';
  const chunks: Uint8Array[] = [];
  let received = 0;
  const reader = response.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;

    received += value.byteLength;
    if (received > KB_SOURCE_MAX_DOWNLOAD_BYTES) {
      await reader.cancel().catch(() => undefined);
      return 'too_large';
    }

    chunks.push(value);
  }

  const bytes = Buffer.concat(chunks);
  const fileName = fileNameFor(fallbackName, contentType);

  return { bytes, contentType, fileName };
}
