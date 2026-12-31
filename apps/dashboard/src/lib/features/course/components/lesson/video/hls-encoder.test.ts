import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/services/api', () => ({
  classroomio: {}
}));

import {
  ALL_HLS_RUNGS,
  firstVariantPlaylistPath,
  segmentSecondsOf,
  selectRungsForSource,
  targetDurationOf
} from './hls-encoder';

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

function mediaPlaylist(targetDuration: number, segmentDuration: number, segmentCount: number, lastDuration: number) {
  const segments = Array.from({ length: segmentCount }, (_, index) => {
    const duration = index === segmentCount - 1 ? lastDuration : segmentDuration;
    return `#EXTINF:${duration},\nseg-${String(index + 1).padStart(5, '0')}.ts`;
  });

  return ['#EXTM3U', `#EXT-X-TARGETDURATION:${targetDuration}`, ...segments, '#EXT-X-ENDLIST'].join('\n');
}

describe('segmentSecondsOf', () => {
  it('reads a 29.97 fps four-second ladder as 4, not its rounded-up target duration', () => {
    expect(segmentSecondsOf(mediaPlaylist(5, 4.004, 10, 1.2))).toBe(4);
  });

  it('reads a 29.97 fps six-second ladder as 6, not its rounded-up target duration', () => {
    expect(segmentSecondsOf(mediaPlaylist(7, 6.006, 10, 2.5))).toBe(6);
  });

  it('reads a two-segment clip from its one full segment', () => {
    expect(segmentSecondsOf(mediaPlaylist(5, 4.004, 2, 1.2))).toBe(4);
    expect(segmentSecondsOf(mediaPlaylist(7, 6.006, 2, 2.5))).toBe(6);
  });

  it('returns null for a one-segment clip, which has no full segment', () => {
    expect(segmentSecondsOf(mediaPlaylist(3, 2.4, 1, 2.4))).toBeNull();
  });
});
