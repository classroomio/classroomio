import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';

import { downloadObjectToTempFile, safeUnlink } from './storage';

const HLS_SEGMENT_DOWNLOAD_CONCURRENCY = 16;

/**
 * The storage key of a segment a playlist names.
 *
 * @throws Error when the line points outside the asset folder the playlist sits in, because playlists are
 * written by the uploader and must not reach another asset's objects.
 */
export function resolveHlsSegmentKey(playlistKey: string, segmentLine: string): string {
  const assetFolder = playlistKey.split('/')[0];
  const candidate = segmentLine.includes('/') ? segmentLine : `${path.posix.dirname(playlistKey)}/${segmentLine}`;
  const segmentKey = path.posix.normalize(candidate);
  const isInsideAssetFolder = Boolean(assetFolder) && segmentKey.startsWith(`${assetFolder}/`);

  if (!isInsideAssetFolder || segmentKey.includes('..') || segmentLine.includes(':')) {
    throw new Error(`HLS playlist ${playlistKey} references a segment outside its asset folder`);
  }

  return segmentKey;
}

export interface HlsSegment {
  key: string;
  startSeconds: number;
  durationSeconds: number;
}

/**
 * The segments a media playlist lists, each with its start time on the playlist's timeline.
 *
 * @throws Error when a segment points outside the playlist's asset folder (see `resolveHlsSegmentKey`).
 */
export function parseHlsSegments(playlistKey: string, playlist: string): HlsSegment[] {
  const segments: HlsSegment[] = [];
  let startSeconds = 0;
  let pendingDuration = 0;

  for (const line of playlist.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#EXTINF:')) {
      const duration = Number.parseFloat(trimmed.slice('#EXTINF:'.length));
      pendingDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
      continue;
    }
    if (!trimmed || trimmed.startsWith('#')) continue;

    segments.push({ key: resolveHlsSegmentKey(playlistKey, trimmed), startSeconds, durationSeconds: pendingDuration });
    startSeconds += pendingDuration;
    pendingDuration = 0;
  }

  return segments;
}

/**
 * The segment playing at `seconds` in a non-empty segment list: the first segment before the start, the last
 * one past the end.
 */
export function hlsSegmentAt(segments: HlsSegment[], seconds: number): HlsSegment {
  let match = segments[0];
  for (const segment of segments) {
    if (segment.startSeconds > seconds) break;

    match = segment;
  }

  return match;
}

/**
 * Download an HLS media playlist and its segment objects from the videos
 * bucket into a temp directory so ffmpeg can read the stream. Segments must
 * live in the playlist's own asset folder. Removes the temp directory when
 * anything fails.
 */
export async function downloadHlsPlaylistToTempFile(
  bucket: string,
  playlistKey: string
): Promise<{ inputPath: string; tempDir: string }> {
  const downloadedPlaylist = await downloadObjectToTempFile(bucket, playlistKey, 'playlist.m3u8');
  const rawPlaylist = await readFile(downloadedPlaylist, 'utf-8');
  await safeUnlink(downloadedPlaylist);

  const tempRoot = path.join(tmpdir(), 'cio-jobs', 'hls-source');
  await mkdir(tempRoot, { recursive: true });
  const tempDir = await mkdtemp(path.join(tempRoot, `${process.pid}_`));

  try {
    const playlistLines = rawPlaylist.split('\n');
    const segmentKeys = new Map<number, string>();

    playlistLines.forEach((line, index) => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        segmentKeys.set(index, resolveHlsSegmentKey(playlistKey, trimmed));
      }
    });

    const segmentKeyQueue = [...segmentKeys.values()];
    let nextEntry = 0;
    let aborted = false;

    const downloadNextSegments = async () => {
      while (!aborted && nextEntry < segmentKeyQueue.length) {
        const segmentKey = segmentKeyQueue[nextEntry++];
        const segmentName = path.basename(segmentKey);

        try {
          const downloadedSegment = await downloadObjectToTempFile(bucket, segmentKey, segmentName);

          try {
            await rename(downloadedSegment, path.join(tempDir, segmentName));
          } catch (error) {
            await safeUnlink(downloadedSegment);
            throw error;
          }
        } catch (error) {
          aborted = true;
          throw error;
        }
      }
    };

    const workerCount = Math.min(HLS_SEGMENT_DOWNLOAD_CONCURRENCY, segmentKeyQueue.length);
    const workerResults = await Promise.allSettled(Array.from({ length: workerCount }, downloadNextSegments));
    const failedWorker = workerResults.find((result): result is PromiseRejectedResult => result.status === 'rejected');

    if (failedWorker) throw failedWorker.reason;

    const localLines = playlistLines.map((line, index) => {
      const segmentKey = segmentKeys.get(index);

      return segmentKey ? path.basename(segmentKey) : line;
    });

    const inputPath = path.join(tempDir, 'playlist.m3u8');
    await writeFile(inputPath, localLines.join('\n'));

    return { inputPath, tempDir };
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

type HlsAssetMetadata = {
  hlsRenditions?: string[];
};

export function readHlsRenditions(metadata: unknown): string[] {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) {
    return [];
  }

  return (metadata as HlsAssetMetadata).hlsRenditions ?? [];
}
