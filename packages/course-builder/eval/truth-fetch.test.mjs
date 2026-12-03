import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { gunzipBounded, isGzip, privateAnswerError, publicHttpUrl, readBounded } from './truth-fetch.mjs';

function streamOf(chunks) {
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) {
      const next = chunks.shift();
      if (next) controller.enqueue(next);
      else controller.close();
    },
    cancel() {
      cancelled = true;
    }
  });

  return { stream, wasCancelled: () => cancelled };
}

describe('publicHttpUrl', () => {
  it('accepts public hosts and resolves a redirect against its base', () => {
    expect(publicHttpUrl('/next', 'https://docs.example.com/a').href).toBe('https://docs.example.com/next');
    expect(publicHttpUrl('http://93.184.216.34/').hostname).toBe('93.184.216.34');
  });

  it('refuses private IP literals, IPv6 included, and other schemes', () => {
    expect(() => publicHttpUrl('http://127.0.0.1:8080/sitemap.xml')).toThrow(/private address/);
    expect(() => publicHttpUrl('http://[::1]/')).toThrow(/private address/);
    expect(() => publicHttpUrl('http://[::ffff:10.0.0.1]/')).toThrow(/private address/);
    expect(() => publicHttpUrl('file:///etc/passwd')).toThrow(/not an http/);
  });
});

describe('privateAnswerError', () => {
  it('passes an answer with only public addresses', () => {
    expect(privateAnswerError('docs.example.com', '93.184.216.34')).toBeNull();
    expect(privateAnswerError('docs.example.com', [{ address: '93.184.216.34', family: 4 }])).toBeNull();
  });

  it('blocks an answer with any private address, or none', () => {
    const mixed = [
      { address: '93.184.216.34', family: 4 },
      { address: '192.168.1.2', family: 4 }
    ];

    expect(privateAnswerError('evil.example.com', mixed)?.code).toBe('EBLOCKED');
    expect(privateAnswerError('evil.example.com', '127.0.0.1')?.code).toBe('EBLOCKED');
    expect(privateAnswerError('evil.example.com', [])?.code).toBe('EBLOCKED');
  });
});

describe('readBounded', () => {
  it('reads a body under the limit whole', async () => {
    const { stream } = streamOf([Buffer.from('abc'), Buffer.from('def')]);

    expect(await readBounded(stream, 10)).toEqual({ bytes: Buffer.from('abcdef'), truncated: false });
  });

  it('stops and cancels the stream once the limit is passed', async () => {
    const { stream, wasCancelled } = streamOf([Buffer.from('abcd'), Buffer.from('efgh'), Buffer.from('ijkl')]);
    const result = await readBounded(stream, 6);

    expect(result.bytes.toString()).toBe('abcdef');
    expect(result.truncated).toBe(true);
    expect(wasCancelled()).toBe(true);
  });

  it('reads a missing body as empty', async () => {
    expect(await readBounded(null, 10)).toEqual({ bytes: Buffer.alloc(0), truncated: false });
  });
});

describe('gunzipBounded', () => {
  it('decodes a gzip body under the limit', async () => {
    const result = await gunzipBounded(gzipSync('<urlset></urlset>'), 1_000);

    expect(result).toEqual({ bytes: Buffer.from('<urlset></urlset>'), truncated: false });
  });

  it('cuts the decoded output at the limit instead of expanding it whole', async () => {
    const result = await gunzipBounded(gzipSync(Buffer.alloc(5_000_000, 'a')), 1_000);

    expect(result.bytes.byteLength).toBe(1_000);
    expect(result.truncated).toBe(true);
  });

  it('marks gzip input that ends early as truncated', async () => {
    const whole = gzipSync(Buffer.alloc(200_000, 'b'));
    const result = await gunzipBounded(whole.subarray(0, whole.byteLength / 2), 1_000_000);

    expect(result.truncated).toBe(true);
  });

  it('recognises gzip by its magic bytes', () => {
    expect(isGzip(gzipSync('x'))).toBe(true);
    expect(isGzip(Buffer.from('<urlset>'))).toBe(false);
  });
});
