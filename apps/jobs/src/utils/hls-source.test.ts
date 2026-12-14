import { describe, expect, it, vi } from 'vitest';

vi.mock('./storage', () => ({ downloadObjectToTempFile: vi.fn(), safeUnlink: vi.fn() }));

import { resolveHlsSegmentKey } from './hls-source';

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
