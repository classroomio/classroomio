import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { FFMPEG_BIN, ffmpegProbeLuma, ffmpegRun } from '../../utils/ffmpeg';
import { frameExtractArgs, type FrameMode } from './thumbnail-frames';

const hasFfmpeg = spawnSync(FFMPEG_BIN, ['-version']).status === 0;
const CHUNK_BYTES = 32 * 1024;

interface ServedFile {
  body: Buffer;
  contentType: string;
}

const files = new Map<string, ServedFile>();
const requestedPaths: string[] = [];
let bytesSent = 0;
let workDir = '';
let server: Server;
let baseUrl = '';

/** Sends one chunk per millisecond, so bytes are counted as ffmpeg reads them rather than as socket buffers fill. */
function sendPaced(res: ServerResponse, body: Buffer): void {
  let offset = 0;
  const timer = setInterval(() => {
    if (res.destroyed || offset >= body.length) {
      clearInterval(timer);
      res.end();
      return;
    }

    const chunk = body.subarray(offset, offset + CHUNK_BYTES);
    offset += chunk.length;
    bytesSent += chunk.length;
    res.write(chunk);
  }, 1);
  res.on('close', () => clearInterval(timer));
}

function startRangeServer(): Promise<void> {
  server = createServer((req, res) => {
    const name = new URL(req.url ?? '/', 'http://localhost').pathname.slice(1);
    requestedPaths.push(name);
    const file = files.get(name);
    if (!file) {
      res.writeHead(404).end();
      return;
    }

    const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Number(range[2]) : file.body.length - 1;
    res.writeHead(range ? 206 : 200, {
      'Accept-Ranges': 'bytes',
      'Content-Type': file.contentType,
      'Content-Length': end - start + 1,
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${file.body.length}` } : {})
    });
    sendPaced(res, file.body.subarray(start, end + 1));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      resolve();
    });
  });
}

async function encodeFixture(name: string, contentType: string, args: string[]): Promise<void> {
  const outputPath = path.join(workDir, name);
  await ffmpegRun(['-hide_banner', '-loglevel', 'error', '-y', ...args, outputPath]);
  files.set(name, { body: await readFile(outputPath), contentType });
}

async function extract(name: string, atSeconds: number | null, mode: FrameMode): Promise<string> {
  const outputPath = path.join(workDir, `${name}-${mode}-${atSeconds}.jpg`);
  await ffmpegRun(frameExtractArgs({ url: `${baseUrl}/${name}`, atSeconds, outputPath }, mode));

  return outputPath;
}

describe.skipIf(!hasFfmpeg)('frameExtractArgs against real ffmpeg over HTTP', () => {
  beforeAll(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'thumbnail-frames-'));
    await startRangeServer();

    const testPattern = ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25'];
    const tone = ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000'];
    await encodeFixture('lecture.mp4', 'video/mp4', [
      ...testPattern,
      ...tone,
      ...['-t', '40', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '25', '-b:v', '3M'],
      ...['-pix_fmt', 'yuv420p', '-c:a', 'aac']
    ]);
    await encodeFixture('seg-00001.ts', 'video/mp2t', [
      ...testPattern,
      ...['-t', '4', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '100', '-pix_fmt', 'yuv420p', '-f', 'mpegts']
    ]);
    files.set('disguised.mp4', {
      body: Buffer.from(`#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\n${baseUrl}/seg-00001.ts\n#EXT-X-ENDLIST\n`),
      contentType: 'application/vnd.apple.mpegurl'
    });
  }, 60_000);

  beforeEach(() => {
    bytesSent = 0;
    requestedPaths.length = 0;
  });

  afterAll(async () => {
    await new Promise((resolve) => server?.close(resolve));
    if (workDir) await rm(workDir, { recursive: true, force: true });
  });

  it('cuts a frame from the middle of an MP4 while reading a small share of it', async () => {
    const framePath = await extract('lecture.mp4', 20, 'keyframe');
    const fileBytes = files.get('lecture.mp4')!.body.length;

    expect((await stat(framePath)).size).toBeGreaterThan(0);
    expect(await ffmpegProbeLuma(framePath)).toBeGreaterThan(8);
    expect(bytesSent).toBeLessThan(fileBytes * 0.15);
  });

  it('decodes forward to the exact time when asked to', async () => {
    const framePath = await extract('lecture.mp4', 20.5, 'exact');

    expect(await ffmpegProbeLuma(framePath)).toBeGreaterThan(8);
    expect(bytesSent).toBeLessThan(files.get('lecture.mp4')!.body.length * 0.15);
  });

  it('takes the first frame of an HLS segment', async () => {
    const framePath = await extract('seg-00001.ts', null, 'keyframe');

    expect(await ffmpegProbeLuma(framePath)).toBeGreaterThan(8);
  });

  it('refuses a playlist disguised as a video without requesting the URLs it names', async () => {
    await expect(extract('disguised.mp4', null, 'keyframe')).rejects.toThrow();
    expect(requestedPaths).not.toContain('seg-00001.ts');
  });
});
