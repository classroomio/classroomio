import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./storage', () => ({ downloadObjectToTempFile: vi.fn(), safeUnlink: vi.fn() }));

import { downloadObjectToTempFile } from './storage';
import { downloadHlsPlaylistToTempFile, resolveHlsSegmentKey } from './hls-source';

const playlistKey = 'asset-1/p360/playlist.m3u8';

describe('resolveHlsSegmentKey', () => {
  it('resolves a bare segment name next to its playlist', () => {
    expect(resolveHlsSegmentKey(playlistKey, 'seg-1.ts')).toBe('asset-1/p360/seg-1.ts');
  });

  it('accepts a key inside the same asset folder', () => {
    expect(resolveHlsSegmentKey(playlistKey, 'asset-1/p360/seg-2.ts')).toBe('asset-1/p360/seg-2.ts');
  });

  it.each([
    ['another asset folder', 'asset-2/p360/seg-1.ts'],
    ['a parent traversal', '../asset-2/p360/seg-1.ts'],
    ['a traversal that returns into another asset', 'asset-1/../asset-2/seg.ts'],
    ['an absolute path', '/asset-2/seg.ts'],
    ['a URL', 'https://example.com/seg.ts']
  ])('rejects %s', (_name, line) => {
    expect(() => resolveHlsSegmentKey(playlistKey, line)).toThrow(/outside its asset folder/);
  });
});

describe('downloadHlsPlaylistToTempFile', () => {
  it('rejects a playlist tag that points at an external URI', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'hls-test-'));
    const file = path.join(dir, 'playlist.m3u8');
    await writeFile(file, '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="file:///etc/passwd"\nseg-1.ts\n');
    vi.mocked(downloadObjectToTempFile).mockResolvedValue(file);

    await expect(downloadHlsPlaylistToTempFile('bucket', playlistKey)).rejects.toThrow(/external URI/);
  });
});
