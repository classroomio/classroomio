import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';

import { downloadObjectToTempFile, safeUnlink } from './storage';

/**
 * Download an HLS media playlist and its segment objects from the videos
 * bucket into a temp directory so ffmpeg can read the stream.
 */
export async function downloadHlsPlaylistToTempFile(
  bucket: string,
  playlistKey: string
): Promise<{ inputPath: string; tempDir: string }> {
  const downloadedPlaylist = await downloadObjectToTempFile(bucket, playlistKey, 'playlist.m3u8');
  const rawPlaylist = await readFile(downloadedPlaylist, 'utf-8');
  await safeUnlink(downloadedPlaylist);

  const tempDir = path.join(tmpdir(), 'cio-jobs', 'hls-source', `${Date.now()}_${process.pid}`);
  await mkdir(tempDir, { recursive: true });

  const playlistPrefix = path.posix.dirname(playlistKey);
  const localLines: string[] = [];

  for (const line of rawPlaylist.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      localLines.push(line);
      continue;
    }

    const segmentKey = trimmed.includes('/') ? trimmed : `${playlistPrefix}/${trimmed}`;
    const localSegmentPath = path.join(tempDir, path.basename(trimmed));
    const downloadedSegment = await downloadObjectToTempFile(bucket, segmentKey, path.basename(trimmed));
    await rename(downloadedSegment, localSegmentPath);
    localLines.push(path.basename(trimmed));
  }

  const inputPath = path.join(tempDir, 'playlist.m3u8');
  await writeFile(inputPath, localLines.join('\n'));

  return { inputPath, tempDir };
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
