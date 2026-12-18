import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({
  objects: new Map<string, string>(),
  failingKey: null as string | null,
  slowKey: null as string | null,
  inFlight: 0,
  peakInFlight: 0,
  started: [] as string[],
  scratchDir: ''
}));

vi.mock('./storage', async () => {
  const { rm: removeFile, writeFile: writeScratch } = await import('node:fs/promises');
  const { setTimeout: wait } = await import('node:timers/promises');
  const { default: nodePath } = await import('node:path');

  return {
    safeUnlink: async (filePath?: string) => {
      if (filePath) await removeFile(filePath, { force: true });
    },
    downloadObjectToTempFile: async (_bucket: string, key: string) => {
      storage.started.push(key);
      storage.inFlight += 1;
      storage.peakInFlight = Math.max(storage.peakInFlight, storage.inFlight);

      try {
        await wait(key === storage.slowKey ? 60 : 5);
        if (key === storage.failingKey) throw new Error(`cannot read ${key}`);

        const localPath = nodePath.join(storage.scratchDir, `${storage.started.length}_${nodePath.basename(key)}`);
        await writeScratch(localPath, storage.objects.get(key) ?? '');

        return localPath;
      } finally {
        storage.inFlight -= 1;
      }
    }
  };
});

import { downloadHlsPlaylistToTempFile, hlsSegmentAt, parseHlsSegments, resolveHlsSegmentKey } from './hls-source';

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

describe('downloadHlsPlaylistToTempFile', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    storage.objects.clear();
    storage.failingKey = null;
    storage.slowKey = null;
    storage.inFlight = 0;
    storage.peakInFlight = 0;
    storage.started = [];
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
    if (storage.scratchDir) await rm(storage.scratchDir, { recursive: true, force: true });
  });

  async function seedPlaylist(segmentCount: number): Promise<string[]> {
    storage.scratchDir = await mkdtemp(path.join(tmpdir(), 'hls-source-test-'));
    const names = Array.from({ length: segmentCount }, (_, index) => `seg-${String(index).padStart(5, '0')}.ts`);
    const lines = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      ...names.flatMap((name) => ['#EXTINF:4.000000,', name]),
      '#EXT-X-ENDLIST'
    ];
    storage.objects.set(playlistKey, lines.join('\n'));
    for (const name of names) storage.objects.set(`asset-1/p360/${name}`, `bytes of ${name}`);

    return names;
  }

  it('fetches segments in parallel, capped, and keeps playlist order', async () => {
    const names = await seedPlaylist(40);

    const { inputPath, tempDir } = await downloadHlsPlaylistToTempFile('videos', playlistKey);
    tempDirs.push(tempDir);

    expect(storage.peakInFlight).toBeGreaterThan(1);
    expect(storage.peakInFlight).toBeLessThanOrEqual(16);

    const playlist = await readFile(inputPath, 'utf-8');
    const listed = playlist.split('\n').filter((line) => line.endsWith('.ts'));
    expect(listed).toEqual(names);

    for (const name of names) {
      expect(await readFile(path.join(tempDir, name), 'utf-8')).toBe(`bytes of ${name}`);
    }
  });

  it('removes the temp directory and stops fetching when a segment fails', async () => {
    await seedPlaylist(60);
    storage.failingKey = 'asset-1/p360/seg-00003.ts';
    const hlsRoot = path.join(tmpdir(), 'cio-jobs', 'hls-source');
    await mkdir(hlsRoot, { recursive: true });
    const dirsBefore = await readdir(hlsRoot);

    await expect(downloadHlsPlaylistToTempFile('videos', playlistKey)).rejects.toThrow('cannot read');

    expect(storage.started.length).toBeLessThan(61);
    expect(await readdir(hlsRoot)).toEqual(dirsBefore);
  });

  it('waits for in-flight segment downloads to settle before it rejects', async () => {
    await seedPlaylist(20);
    storage.failingKey = 'asset-1/p360/seg-00000.ts';
    storage.slowKey = 'asset-1/p360/seg-00001.ts';

    await expect(downloadHlsPlaylistToTempFile('videos', playlistKey)).rejects.toThrow('cannot read');

    expect(storage.inFlight).toBe(0);
  });

  it('leaves a playlist with no segments untouched', async () => {
    storage.scratchDir = await mkdtemp(path.join(tmpdir(), 'hls-source-test-'));
    storage.objects.set(playlistKey, '#EXTM3U\n#EXT-X-ENDLIST\n');

    const { inputPath, tempDir } = await downloadHlsPlaylistToTempFile('videos', playlistKey);
    tempDirs.push(tempDir);

    expect(await readFile(inputPath, 'utf-8')).toBe('#EXTM3U\n#EXT-X-ENDLIST\n');
  });
});
