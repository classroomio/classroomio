import { describe, expect, it, vi } from 'vitest';

vi.mock('./storage', () => ({ downloadObjectToTempFile: vi.fn(), safeUnlink: vi.fn() }));

import { hlsSegmentAt, parseHlsSegments, resolveHlsSegmentKey } from './hls-source';

const playlistKey = 'asset-1/p360/playlist.m3u8';

const PLAYLIST = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:4
#EXT-X-MEDIA-SEQUENCE:1
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:4.000000,
seg-00001.ts
#EXTINF:4.000000,
seg-00002.ts
#EXTINF:2.500000,
seg-00003.ts
#EXT-X-ENDLIST
`;

describe('parseHlsSegments', () => {
  it('lists each segment with its key and place on the timeline', () => {
    expect(parseHlsSegments(playlistKey, PLAYLIST)).toEqual([
      { key: 'asset-1/p360/seg-00001.ts', startSeconds: 0, durationSeconds: 4 },
      { key: 'asset-1/p360/seg-00002.ts', startSeconds: 4, durationSeconds: 4 },
      { key: 'asset-1/p360/seg-00003.ts', startSeconds: 8, durationSeconds: 2.5 }
    ]);
  });

  it('reads CRLF playlists and segments with no EXTINF', () => {
    const segments = parseHlsSegments(playlistKey, '#EXTM3U\r\n#EXTINF:3,\r\nseg-1.ts\r\nseg-2.ts\r\n');

    expect(segments).toEqual([
      { key: 'asset-1/p360/seg-1.ts', startSeconds: 0, durationSeconds: 3 },
      { key: 'asset-1/p360/seg-2.ts', startSeconds: 3, durationSeconds: 0 }
    ]);
  });

  it('rejects a playlist that names another asset’s segment', () => {
    expect(() => parseHlsSegments(playlistKey, '#EXTINF:4,\nasset-2/p360/seg-1.ts\n')).toThrow(
      /outside its asset folder/
    );
  });
});

describe('hlsSegmentAt', () => {
  const segments = parseHlsSegments(playlistKey, PLAYLIST);

  it('finds the segment playing at a time', () => {
    expect(hlsSegmentAt(segments, 0).key).toBe('asset-1/p360/seg-00001.ts');
    expect(hlsSegmentAt(segments, 3.99).key).toBe('asset-1/p360/seg-00001.ts');
    expect(hlsSegmentAt(segments, 4).key).toBe('asset-1/p360/seg-00002.ts');
    expect(hlsSegmentAt(segments, 9).key).toBe('asset-1/p360/seg-00003.ts');
  });

  it('clamps to the first and last segment', () => {
    expect(hlsSegmentAt(segments, -1).key).toBe('asset-1/p360/seg-00001.ts');
    expect(hlsSegmentAt(segments, 999).key).toBe('asset-1/p360/seg-00003.ts');
  });
});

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
