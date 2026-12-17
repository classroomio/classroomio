import { describe, expect, it } from 'vitest';

import { frameExtractArgs, jpegRequalityArgs, slotCandidateTimes } from './thumbnail-frames';

const request = {
  url: 'https://storage.test/videos/a/source.mp4?X-Amz-Signature=x',
  atSeconds: 300,
  outputPath: '/t/o.jpg'
};

function indexOf(args: string[], flag: string): number {
  const index = args.indexOf(flag);
  expect(index, `${flag} is missing`).toBeGreaterThanOrEqual(0);

  return index;
}

describe('slotCandidateTimes', () => {
  it('targets 30/50/70% of the video and moves 5% either way when a frame is black', () => {
    expect(slotCandidateTimes('start', 600)).toEqual([180, 150, 210]);
    expect(slotCandidateTimes('middle', 600)).toEqual([300, 270, 330]);
    expect(slotCandidateTimes('end', 600)).toEqual([420, 390, 450]);
  });

  it('keeps every time inside the video', () => {
    for (const seconds of slotCandidateTimes('end', 2)) {
      expect(seconds).toBeGreaterThanOrEqual(0);
      expect(seconds).toBeLessThanOrEqual(1.9);
    }
  });

  it('collapses to a single try when the video is too short to move within', () => {
    expect(slotCandidateTimes('middle', 0)).toEqual([0]);
    expect(slotCandidateTimes('middle', 0.05)).toEqual([0]);
  });
});

describe('frameExtractArgs', () => {
  it('seeks the input before opening it, so ffmpeg jumps through the index instead of decoding from the start', () => {
    for (const mode of ['keyframe', 'exact'] as const) {
      const args = frameExtractArgs(request, mode);
      expect(indexOf(args, '-ss')).toBeLessThan(indexOf(args, '-i'));
      expect(args[indexOf(args, '-ss') + 1]).toBe('300.000');
    }
  });

  it('decodes only a keyframe in keyframe mode', () => {
    const args = frameExtractArgs(request, 'keyframe');
    const inputIndex = indexOf(args, '-i');

    expect(args[indexOf(args, '-skip_frame') + 1]).toBe('nokey');
    expect(indexOf(args, '-skip_frame')).toBeLessThan(inputIndex);
    expect(indexOf(args, '-noaccurate_seek')).toBeLessThan(inputIndex);
  });

  it('decodes forward to the exact time in exact mode', () => {
    const args = frameExtractArgs(request, 'exact');

    expect(args).not.toContain('-skip_frame');
    expect(args).not.toContain('-noaccurate_seek');
  });

  it('restricts the demuxers and protocols ffmpeg may use on the upload', () => {
    const args = frameExtractArgs(request, 'keyframe');
    const inputIndex = indexOf(args, '-i');

    expect(args[indexOf(args, '-format_whitelist') + 1]).toBe('mov,matroska,avi,mpegts');
    expect(args[indexOf(args, '-protocol_whitelist') + 1]).toBe('http,https,tcp,tls');
    expect(indexOf(args, '-format_whitelist')).toBeLessThan(inputIndex);
    expect(indexOf(args, '-protocol_whitelist')).toBeLessThan(inputIndex);
  });

  it('verifies the storage certificate on an https source', () => {
    const args = frameExtractArgs(request, 'keyframe');

    expect(args[indexOf(args, '-tls_verify') + 1]).toBe('1');
    expect(indexOf(args, '-tls_verify')).toBeLessThan(indexOf(args, '-i'));
  });

  it('leaves out the certificate check on a plain http source, which ffmpeg would refuse', () => {
    const args = frameExtractArgs({ ...request, url: 'http://storage:9000/videos/a/source.mp4' }, 'keyframe');

    expect(args).not.toContain('-tls_verify');
  });

  it('takes the first frame when no time is given', () => {
    const args = frameExtractArgs({ ...request, atSeconds: null }, 'keyframe');

    expect(args).not.toContain('-ss');
    expect(args).not.toContain('-noaccurate_seek');
  });

  it('writes a single frame, video only, to the output path', () => {
    const args = frameExtractArgs(request, 'keyframe');

    expect(args[indexOf(args, '-frames:v') + 1]).toBe('1');
    expect(args).toEqual(expect.arrayContaining(['-an', '-sn', '-dn']));
    expect(args.at(-1)).toBe('/t/o.jpg');
  });
});

describe('jpegRequalityArgs', () => {
  it('re-encodes a local file at the given quality', () => {
    expect(jpegRequalityArgs('/t/in.jpg', '/t/out.jpg', 9)).toEqual([
      '-hide_banner',
      '-nostdin',
      '-y',
      '-i',
      '/t/in.jpg',
      '-q:v',
      '9',
      '/t/out.jpg'
    ]);
  });
});
