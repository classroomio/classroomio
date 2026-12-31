import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/services/api', () => ({
  classroomio: {}
}));

import { ALL_HLS_RUNGS, firstVariantPlaylistPath, selectRungsForSource, targetDurationOf } from './hls-encoder';

function mockTrack(height: number) {
  return { displayHeight: height, displayWidth: Math.round(height * (16 / 9)) };
}

describe('selectRungsForSource', () => {
  it('returns 360p and 720p for HD sources under 100MB', () => {
    const rungs = selectRungsForSource(mockTrack(1080) as never, 720, 50 * 1024 * 1024);

    expect(rungs.map((rung) => rung.name)).toEqual(['p360', 'p720']);
  });

  it('returns only the highest rung for large HD sources', () => {
    const rungs = selectRungsForSource(mockTrack(1080) as never, 720, 195 * 1024 * 1024);

    expect(rungs).toEqual([ALL_HLS_RUNGS.find((rung) => rung.name === 'p720')]);
  });

  it('returns a single 360p rung for low-resolution sources', () => {
    const rungs = selectRungsForSource(mockTrack(480) as never, 720, 200 * 1024 * 1024);

    expect(rungs.map((rung) => rung.name)).toEqual(['p360']);
  });
});

describe('firstVariantPlaylistPath', () => {
  it('returns the playlist listed after the first stream entry', () => {
    const master = [
      '#EXTM3U',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="audio",URI="audio/playlist.m3u8"',
      '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,AUDIO="aud"',
      'p360/playlist.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,AUDIO="aud"',
      'p720/playlist.m3u8'
    ].join('\n');

    expect(firstVariantPlaylistPath(master)).toBe('p360/playlist.m3u8');
  });

  it('returns null when the master lists no variants', () => {
    expect(firstVariantPlaylistPath('#EXTM3U\n')).toBeNull();
  });
});

describe('targetDurationOf', () => {
  it('reads the target duration of an existing four-second ladder', () => {
    const playlist = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nseg-00001.ts\n';

    expect(targetDurationOf(playlist)).toBe(4);
  });

  it('returns null when the playlist has no target duration', () => {
    expect(targetDurationOf('#EXTM3U\n#EXTINF:4.0,\nseg-00001.ts\n')).toBeNull();
  });
});
