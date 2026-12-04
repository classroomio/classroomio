/**
 * Byte-bounded, public-only HTTP helpers for the ground-truth collector (eval/collect-truth.mjs). Evaluation tooling
 * only; it never ships.
 */
import { isIP } from 'node:net';
import { createGunzip } from 'node:zlib';

import { isPrivateAddress } from '../dist/index.js';

export const MAX_REDIRECTS = 5;

function blockedError(message) {
  const error = new Error(message);
  error.code = 'EBLOCKED';

  return error;
}

/** The URL as an http(s) URL. Throws an `EBLOCKED` error for another scheme or a private IP literal host. */
export function publicHttpUrl(value, base) {
  const url = new URL(value, base);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw blockedError(`not an http(s) URL: ${url.href}`);

  const bareHost = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(bareHost) !== 0 && isPrivateAddress(bareHost)) throw blockedError(`private address: ${url.href}`);

  return url;
}

/** An `EBLOCKED` error when any resolved address is private (or none resolved), otherwise null. */
export function privateAnswerError(hostname, addresses) {
  const list = Array.isArray(addresses) ? addresses.map((entry) => entry.address) : [addresses];
  if (list.length > 0 && list.every((address) => !isPrivateAddress(address))) return null;

  return blockedError(`${hostname} resolves to a private address`);
}

/**
 * Reads a web stream into at most `maxBytes` bytes and cancels it once the limit is passed, so an oversized body is
 * never buffered whole.
 */
export async function readBounded(stream, maxBytes) {
  if (!stream) return { bytes: Buffer.alloc(0), truncated: false };

  const reader = stream.getReader();
  const chunks = [];
  let size = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { bytes: Buffer.concat(chunks), truncated: false };

    const room = maxBytes - size;
    if (value.byteLength > room) {
      chunks.push(Buffer.from(value.subarray(0, room)));
      await reader.cancel().catch(() => {});

      return { bytes: Buffer.concat(chunks), truncated: true };
    }

    chunks.push(Buffer.from(value));
    size += value.byteLength;
  }
}

export function isGzip(bytes) {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/**
 * Decompresses gzip bytes into at most `maxBytes` decoded bytes, stopping the decoder once the limit is passed.
 * `truncated` is true when output was cut at the limit or the input ended early.
 */
export function gunzipBounded(bytes, maxBytes) {
  return new Promise((resolve) => {
    const decoder = createGunzip();
    const chunks = [];
    let size = 0;
    let settled = false;
    const settle = (truncated) => {
      if (settled) return;

      settled = true;
      resolve({ bytes: Buffer.concat(chunks), truncated });
    };

    decoder.on('data', (chunk) => {
      if (settled) return;

      const room = maxBytes - size;
      if (chunk.byteLength > room) {
        chunks.push(chunk.subarray(0, room));
        settle(true);
        decoder.destroy();
        return;
      }

      chunks.push(chunk);
      size += chunk.byteLength;
    });
    decoder.on('end', () => settle(false));
    decoder.on('error', () => settle(true));
    decoder.end(bytes);
  });
}
