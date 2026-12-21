import { existsSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';

import { sniffMediaType } from '@cio/core/services/assets/media-sniff';
import {
  fetchRemoteMedia,
  parseRemoteMediaUrl,
  RemoteMediaError,
  type TRemoteMediaDeps,
  type TRemoteResponse,
  type TRemoteTarget
} from '@cio/core/services/assets/remote-media';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(56)]);
const PUBLIC = '93.184.216.34';

type TRoute = { status?: number; headers?: Record<string, string>; body?: Buffer | Buffer[] };

function fakeNetwork(routes: Record<string, TRoute>, dns: Record<string, string[]> = {}) {
  const opened: TRemoteTarget[] = [];
  const deps: TRemoteMediaDeps = {
    resolve: async (hostname) =>
      (dns[hostname] ?? [PUBLIC]).map((address) => ({ address, family: address.includes(':') ? 6 : 4 })),
    open: async (target): Promise<TRemoteResponse> => {
      opened.push(target);
      const route = routes[target.url.href] ?? { status: 404 };
      const chunks = route.body ? (Array.isArray(route.body) ? route.body : [route.body]) : [];

      return { status: route.status ?? 200, headers: route.headers ?? {}, body: Readable.from(chunks) };
    }
  };

  return { deps, opened };
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RemoteMediaError) return error.code;
    throw error;
  }

  return 'OK';
}

const image = { kind: 'image' as const, maxBytes: 1024, timeoutMs: 5000 };

describe('remote media fetcher', () => {
  it.each([
    ['http', 'http://files.test/a.png', 'URL_NOT_ALLOWED'],
    ['loopback IPv4', 'https://127.0.0.1/a.png', 'HOST_NOT_ALLOWED'],
    ['private 10.x', 'https://10.1.2.3/a.png', 'HOST_NOT_ALLOWED'],
    ['cloud metadata', 'https://169.254.169.254/latest/meta-data', 'HOST_NOT_ALLOWED'],
    ['loopback IPv6', 'https://[::1]/a.png', 'HOST_NOT_ALLOWED'],
    ['IPv4-mapped IPv6', 'https://[::ffff:127.0.0.1]/a.png', 'HOST_NOT_ALLOWED'],
    ['localhost', 'https://localhost/a.png', 'HOST_NOT_ALLOWED'],
    ['internal name', 'https://metadata.google.internal/a.png', 'HOST_NOT_ALLOWED'],
    ['a non-default port', 'https://files.test:8443/a.png', 'URL_NOT_ALLOWED'],
    ['credentials', 'https://user:pass@files.test/a.png', 'URL_NOT_ALLOWED'],
    ['decimal IPv4', 'https://2130706433/a.png', 'HOST_NOT_ALLOWED'],
    ['short IPv4', 'https://127.1/a.png', 'HOST_NOT_ALLOWED'],
    ['hex IPv4', 'https://0x7f.0.0.1/a.png', 'HOST_NOT_ALLOWED'],
    ['octal IPv4', 'https://0177.0.0.1/a.png', 'HOST_NOT_ALLOWED'],
    ['one hex number', 'https://0x7f000001/a.png', 'HOST_NOT_ALLOWED'],
    ['one octal number', 'https://017700000001/a.png', 'HOST_NOT_ALLOWED'],
    ['short cloud metadata', 'https://169.254.43518/latest/meta-data', 'HOST_NOT_ALLOWED'],
    ['IPv4-mapped cloud metadata', 'https://[::ffff:169.254.169.254]/latest/meta-data', 'HOST_NOT_ALLOWED'],
    ['IPv6 unique-local', 'https://[fd00::1]/a.png', 'HOST_NOT_ALLOWED'],
    ['IPv6 link-local', 'https://[fe80::1]/a.png', 'HOST_NOT_ALLOWED']
  ])('refuses %s before connecting', async (_label, url, code) => {
    const { deps, opened } = fakeNetwork({});

    expect(() => parseRemoteMediaUrl(url)).toThrow(RemoteMediaError);
    expect(await codeOf(fetchRemoteMedia(url, image, deps))).toBe(code);
    expect(opened).toEqual([]);
  });

  it('refuses a DNS name that resolves to a private address, even next to a public one', async () => {
    const { deps, opened } = fakeNetwork({}, { 'evil.test': [PUBLIC, '192.168.1.10'] });

    expect(await codeOf(fetchRemoteMedia('https://evil.test/a.png', image, deps))).toBe('HOST_NOT_ALLOWED');
    expect(opened).toEqual([]);
  });

  it.each([
    ['IPv6 unique-local', 'fd00::1'],
    ['IPv6 link-local', 'fe80::1'],
    ['IPv4-mapped cloud metadata', '::ffff:a9fe:a9fe']
  ])('refuses a DNS answer in the %s range', async (_label, address) => {
    const { deps, opened } = fakeNetwork({}, { 'evil.test': [address] });

    expect(await codeOf(fetchRemoteMedia('https://evil.test/a.png', image, deps))).toBe('HOST_NOT_ALLOWED');
    expect(opened).toEqual([]);
  });

  it('gives up when the server does not answer within the connect limit', async () => {
    let signal: AbortSignal | undefined;
    const deps: TRemoteMediaDeps = {
      resolve: async () => [{ address: PUBLIC, family: 4 }],
      open: (_target, abort) => {
        signal = abort;
        return new Promise<never>(() => undefined);
      }
    };

    const started = Date.now();
    const error = await fetchRemoteMedia('https://files.test/a.png', { ...image, connectTimeoutMs: 50 }, deps).catch(
      (caught: unknown) => caught
    );

    expect(error).toMatchObject({ code: 'TIMEOUT', message: 'the server did not answer in time' });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(signal?.aborted).toBe(true);
  });

  it('gives up on a DNS lookup still pending when the whole time limit ends', async () => {
    let opened = false;
    const deps: TRemoteMediaDeps = {
      resolve: () => new Promise(() => undefined),
      open: async () => {
        opened = true;
        return { status: 200, headers: {}, body: Readable.from([PNG]) };
      }
    };

    const started = Date.now();
    const error = await fetchRemoteMedia(
      'https://files.test/a.png',
      { ...image, timeoutMs: 50, connectTimeoutMs: 15_000 },
      deps
    ).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ code: 'TIMEOUT', message: 'the download took too long' });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(opened).toBe(false);
  });

  it('does not connect when DNS answers after the time limit ended', async () => {
    let opened = false;
    const deps: TRemoteMediaDeps = {
      resolve: () => new Promise((resolve) => setTimeout(() => resolve([{ address: PUBLIC, family: 4 }]), 100)),
      open: async () => {
        opened = true;
        return { status: 200, headers: {}, body: Readable.from([PNG]) };
      }
    };

    await fetchRemoteMedia('https://files.test/a.png', { ...image, timeoutMs: 20 }, deps).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(opened).toBe(false);
  });

  it('gives up when the whole download takes longer than its time limit', async () => {
    const deps: TRemoteMediaDeps = {
      resolve: async () => [{ address: PUBLIC, family: 4 }],
      open: async () => ({ status: 200, headers: {}, body: new Readable({ read() {} }) })
    };

    const error = await fetchRemoteMedia('https://files.test/a.png', { ...image, timeoutMs: 50 }, deps).catch(
      (caught: unknown) => caught
    );

    expect(error).toMatchObject({ code: 'TIMEOUT', message: 'the download took too long' });
  });

  it('refuses a redirect to a private IP and to a name that resolves to one', async () => {
    const { deps, opened } = fakeNetwork(
      {
        'https://files.test/a.png': { status: 302, headers: { location: 'https://10.0.0.1/a.png' } },
        'https://files.test/b.png': { status: 301, headers: { location: '/c.png' } },
        'https://files.test/c.png': { status: 307, headers: { location: 'https://rebind.test/c.png' } }
      },
      { 'rebind.test': ['127.0.0.1'] }
    );

    expect(await codeOf(fetchRemoteMedia('https://files.test/a.png', image, deps))).toBe('HOST_NOT_ALLOWED');
    expect(await codeOf(fetchRemoteMedia('https://files.test/b.png', image, deps))).toBe('HOST_NOT_ALLOWED');
    expect(opened.map((target) => target.url.href)).toEqual([
      'https://files.test/a.png',
      'https://files.test/b.png',
      'https://files.test/c.png'
    ]);
  });

  it('refuses an http redirect and stops after five redirects', async () => {
    const loop = Object.fromEntries(
      Array.from({ length: 7 }, (_, index) => [
        `https://files.test/${index}.png`,
        { status: 302, headers: { location: `/${index + 1}.png` } }
      ])
    );
    const { deps } = fakeNetwork({
      ...loop,
      'https://files.test/http.png': { status: 302, headers: { location: 'http://files.test/a.png' } }
    });

    expect(await codeOf(fetchRemoteMedia('https://files.test/http.png', image, deps))).toBe('URL_NOT_ALLOWED');
    expect(await codeOf(fetchRemoteMedia('https://files.test/0.png', image, deps))).toBe('TOO_MANY_REDIRECTS');
  });

  it('connects to the vetted address, not a fresh lookup', async () => {
    const { deps, opened } = fakeNetwork(
      { 'https://files.test/a.png': { body: PNG, headers: { 'content-type': 'image/png' } } },
      { 'files.test': ['93.184.216.35'] }
    );
    const fetched = await fetchRemoteMedia('https://files.test/a.png', image, deps);
    await fetched.dispose();

    expect(opened[0]).toMatchObject({ address: '93.184.216.35', family: 4 });
  });

  it('refuses an oversized body by its declared length and while streaming', async () => {
    const { deps, opened } = fakeNetwork({
      'https://files.test/declared.png': { body: PNG, headers: { 'content-length': '5000' } },
      'https://files.test/streamed.png': { body: [PNG, Buffer.alloc(600), Buffer.alloc(600)] }
    });

    expect(await codeOf(fetchRemoteMedia('https://files.test/declared.png', image, deps))).toBe('TOO_LARGE');
    expect(await codeOf(fetchRemoteMedia('https://files.test/streamed.png', image, deps))).toBe('TOO_LARGE');
    expect(opened).toHaveLength(2);
  });

  it('refuses a body whose bytes are not the expected kind, whatever its declared type', async () => {
    const { deps } = fakeNetwork({
      'https://files.test/page.png': {
        body: Buffer.from('<!doctype html><script>alert(1)</script>'),
        headers: { 'content-type': 'image/png' }
      },
      'https://files.test/logo.svg': {
        body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
        headers: { 'content-type': 'image/svg+xml' }
      }
    });

    expect(await codeOf(fetchRemoteMedia('https://files.test/page.png', image, deps))).toBe('WRONG_TYPE');
    expect(await codeOf(fetchRemoteMedia('https://files.test/logo.svg', image, deps))).toBe('WRONG_TYPE');
  });

  it('refuses a non-2xx answer and a checksum mismatch', async () => {
    const { deps } = fakeNetwork({ 'https://files.test/a.png': { body: PNG } });

    expect(await codeOf(fetchRemoteMedia('https://files.test/missing.png', image, deps))).toBe('HTTP_STATUS');
    expect(await codeOf(fetchRemoteMedia('https://files.test/a.png', { ...image, sha256: 'a'.repeat(64) }, deps))).toBe(
      'CHECKSUM_MISMATCH'
    );
  });

  it('stores a good file in a temporary file that dispose removes', async () => {
    const { deps } = fakeNetwork({ 'https://files.test/photos/My%20Cover.png': { body: PNG } });
    const fetched = await fetchRemoteMedia('https://files.test/photos/My%20Cover.png', image, deps);

    expect(fetched).toMatchObject({ mimeType: 'image/png', byteSize: PNG.length, fileName: 'My-Cover.png' });
    expect(readFileSync(fetched.filePath).equals(PNG)).toBe(true);
    await fetched.dispose();
    expect(existsSync(fetched.filePath)).toBe(false);
  });
});

describe('media type sniffing', () => {
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);
  const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

  it.each([
    ['mp4', Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom')]), 'video', {}, 'video/mp4'],
    ['mov', Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from('ftypqt  ')]), 'video', {}, 'video/quicktime'],
    ['mkv', Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), 'video', {}, 'video/x-matroska'],
    ['avi', Buffer.from('RIFF\0\0\0\0AVI '), 'video', {}, 'video/x-msvideo'],
    ['pdf', Buffer.from('%PDF-1.7'), 'document', {}, 'application/pdf'],
    [
      'docx by name',
      zip,
      'document',
      { fileName: 'notes.docx' },
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ],
    ['a zip with no office hint', zip, 'document', { fileName: 'archive.zip' }, null],
    ['xls by declared type', ole, 'document', { declaredType: 'application/vnd.ms-excel' }, 'application/vnd.ms-excel'],
    ['csv text', Buffer.from('a,b\n1,2\n'), 'document', { fileName: 'data.csv' }, 'text/csv'],
    ['binary named csv', Buffer.from([0x61, 0x00, 0x62]), 'document', { fileName: 'data.csv' }, null],
    ['html named pdf', Buffer.from('<html></html>'), 'document', { fileName: 'notes.pdf' }, null],
    ['a video given as an image', Buffer.from('%PDF-1.7'), 'image', {}, null],
    [
      'an AVIF image given as a video',
      Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypavif\0\0\0\0avifmif1miaf')]),
      'video',
      {},
      null
    ],
    [
      'an ftyp box with no video brand',
      Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from('ftypcrx \0\0\0\0crx ')]),
      'video',
      {},
      null
    ],
    [
      'mp4 by compatible brand',
      Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypXAVC\0\0\0\0XAVCmp42')]),
      'video',
      {},
      'video/mp4'
    ],
    [
      'an HTML error page named csv',
      Buffer.from('\n<!DOCTYPE html><html><body>Not found</body></html>'),
      'document',
      { fileName: 'data.csv' },
      null
    ],
    [
      'an SVG named csv',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'document',
      { fileName: 'data.csv' },
      null
    ],
    ['an HTML fragment named py', Buffer.from('<iframe src="x"></iframe>'), 'document', { fileName: 'a.py' }, null],
    ['python with a comparison', Buffer.from('print(1 < 2)\n'), 'document', { fileName: 'a.py' }, 'text/x-python']
  ])('%s', (_label, head, kind, hint, expected) => {
    expect(sniffMediaType(head as Buffer, kind as 'video' | 'document' | 'image', hint)).toBe(expected);
  });
});
