import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';

import { getAssetById, getJobStep, updateAsset, updateMediaJob, upsertJobStep } from '@cio/db/queries';
import { ZGenerateThumbnailPayload, type TGenerateThumbnailPayload } from '@cio/jobs/payloads/media';

import {
  mediaBucket,
  presignObjectUrl,
  readObjectText,
  safeUnlink,
  uploadBufferToBucket,
  videosBucket
} from '../../utils/storage';
import { hlsSegmentAt, parseHlsSegments } from '../../utils/hls-source';
import { errorMessage, throwIfCancelRequested } from '../../utils/cancel';
import { getStorageConfig } from '../../config/storage';
import { ffmpegProbeLuma, ffmpegRun, ffprobeJson, remoteMediaInputArgs } from '../../utils/ffmpeg';
import { log } from '../../utils/logger';
import {
  SLOT_ORDER,
  SMALLER_QSCALES,
  frameExtractArgs,
  jpegRequalityArgs,
  slotCandidateTimes,
  type FrameMode,
  type Slot
} from './thumbnail-frames';

const STEP_KEY = 'generate-thumbnail';
const DOMAIN = 'media';
/** Frames whose mean luma (0-255) sits below this threshold are treated as blank/black. */
const BLACK_LUMA_THRESHOLD = 8;
const DEFAULT_DURATION_SECONDS = 10;
/** Hard ceiling for a stored thumbnail. Frames over this are re-encoded at lower quality. */
const MAX_THUMBNAIL_BYTES = 500 * 1024;
const REMOTE_READ_TIMEOUT_MS = 60_000;
const WORK_ROOT = path.join(tmpdir(), 'cio-jobs', 'thumbs');

interface CandidateUpload {
  slot: Slot;
  url: string;
  meanLuma: number;
  isBlack: boolean;
}

interface ThumbnailResult {
  bucket: string;
  candidates: Array<{ slot: Slot; url: string }>;
  publicUrl: string | null;
}

/** The object holding the frame shown at some time, and the offset into it (null for its first frame). */
interface FrameLocation {
  key: string;
  atSeconds: number | null;
}

interface SourceTimeline {
  durationSeconds: number;
  locate(seconds: number): FrameLocation;
}

interface SlotCapture {
  buffer: Buffer;
  meanLuma: number;
}

interface SlotFrame {
  slot: Slot;
  capture: SlotCapture;
}

async function probeDurationSeconds(storageKey: string): Promise<number> {
  try {
    const url = await presignObjectUrl(videosBucket(), storageKey);
    const probe = await ffprobeJson(url, remoteMediaInputArgs(url), { timeoutMs: REMOTE_READ_TIMEOUT_MS });
    const duration = Number(probe.format.duration);
    if (Number.isFinite(duration) && duration > 0) return duration;
  } catch (error) {
    log.warn('generate-thumbnail-duration-probe-failed', { storageKey, error: errorMessage(error) });
  }

  return DEFAULT_DURATION_SECONDS;
}

async function fileTimeline(
  storageKey: string,
  knownDurationSeconds: number | null | undefined
): Promise<SourceTimeline> {
  const durationSeconds =
    knownDurationSeconds && knownDurationSeconds > 0 ? knownDurationSeconds : await probeDurationSeconds(storageKey);

  return {
    durationSeconds,
    locate: (seconds) => ({ key: storageKey, atSeconds: seconds })
  };
}

/** Each time maps to the first frame of the segment covering it; HLS segments start on a keyframe. */
async function hlsTimeline(playlistKey: string): Promise<SourceTimeline> {
  const playlist = await readObjectText(videosBucket(), playlistKey);
  const segments = parseHlsSegments(playlistKey, playlist);
  if (segments.length === 0) {
    throw new Error(`HLS playlist ${playlistKey} lists no segments`);
  }

  const last = segments[segments.length - 1];
  const playlistSeconds = last.startSeconds + last.durationSeconds;

  return {
    durationSeconds: playlistSeconds > 0 ? playlistSeconds : DEFAULT_DURATION_SECONDS,
    locate: (seconds) => ({ key: hlsSegmentAt(segments, seconds).key, atSeconds: null })
  };
}

async function hasContent(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).size > 0;
  } catch {
    return false;
  }
}

async function runFrameExtract(url: string, location: FrameLocation, outputPath: string, mode: FrameMode) {
  await safeUnlink(outputPath);
  const args = frameExtractArgs({ url, atSeconds: location.atSeconds, outputPath }, mode);
  await ffmpegRun(args, { timeoutMs: REMOTE_READ_TIMEOUT_MS });

  if (!(await hasContent(outputPath))) {
    throw new Error(`ffmpeg decoded no ${mode} frame from ${location.key}`);
  }
}

/** Write the frame at `location` to `outputPath`, reading only the bytes around it from storage. */
async function extractFrame(location: FrameLocation, outputPath: string): Promise<void> {
  const url = await presignObjectUrl(videosBucket(), location.key);

  try {
    await runFrameExtract(url, location, outputPath, 'keyframe');
  } catch (error) {
    log.warn('generate-thumbnail-keyframe-failed', { key: location.key, error: errorMessage(error) });
    await runFrameExtract(url, location, outputPath, 'exact');
  }
}

/**
 * The JPEG at `framePath`, re-encoded locally at lower quality until it fits under MAX_THUMBNAIL_BYTES.
 * Returns the smallest encoding when even the lowest quality overshoots.
 */
async function fitUnderSizeCap(framePath: string, scratchPath: string): Promise<Buffer> {
  const original = await readFile(framePath);
  if (original.length <= MAX_THUMBNAIL_BYTES) return original;

  let smallest = original;
  for (const qscale of SMALLER_QSCALES) {
    await ffmpegRun(jpegRequalityArgs(framePath, scratchPath, qscale));
    const reencoded = await readFile(scratchPath);
    if (reencoded.length < smallest.length) smallest = reencoded;
    if (reencoded.length <= MAX_THUMBNAIL_BYTES) return reencoded;
  }

  return smallest;
}

/**
 * The first non-black frame among the slot's candidate times. When every candidate is black, returns the last
 * one so the picker can still show it with a warning; returns null when no frame could be decoded.
 */
async function captureSlot(timeline: SourceTimeline, slot: Slot, workDir: string): Promise<SlotCapture | null> {
  const framePath = path.join(workDir, `${slot}.jpg`);
  const tried = new Set<string>();
  let lastBlackFrame: SlotCapture | null = null;

  for (const seconds of slotCandidateTimes(slot, timeline.durationSeconds)) {
    const location = timeline.locate(seconds);
    const locationId = `${location.key}@${location.atSeconds}`;
    if (tried.has(locationId)) continue;

    tried.add(locationId);
    try {
      await extractFrame(location, framePath);
      const meanLuma = await ffmpegProbeLuma(framePath);
      if (meanLuma >= BLACK_LUMA_THRESHOLD) {
        const buffer = await fitUnderSizeCap(framePath, path.join(workDir, `${slot}-requality.jpg`));
        return { buffer, meanLuma };
      }

      const buffer = await readFile(framePath);
      lastBlackFrame = { buffer, meanLuma };
      log.warn('generate-thumbnail-black-frame', { slot, atSeconds: seconds, luma: meanLuma });
    } catch (error) {
      log.warn('generate-thumbnail-slot-attempt-failed', { slot, atSeconds: seconds, error: errorMessage(error) });
    }
  }

  return lastBlackFrame;
}

async function uploadCandidate(assetId: string, slotFrame: SlotFrame): Promise<CandidateUpload> {
  const { slot, capture } = slotFrame;
  const key = `thumbnails/${assetId}/${slot}-${Date.now()}.jpg`;
  await uploadBufferToBucket(mediaBucket(), key, capture.buffer, 'image/jpeg', 'public, max-age=31536000');

  const baseUrl = getStorageConfig().mediaPublicBaseUrl;
  const url = baseUrl ? `${baseUrl.replace(/\/$/, '')}/${key}` : key;

  return { slot, url, meanLuma: capture.meanLuma, isBlack: capture.meanLuma < BLACK_LUMA_THRESHOLD };
}

/**
 * Capture every slot in parallel, returning the frames in SLOT_ORDER. Waits for every slot to finish
 * before removing the scratch directory, then throws the first slot's error if any failed.
 */
async function captureFrames(timeline: SourceTimeline, mediaJobId: string): Promise<SlotFrame[]> {
  await mkdir(WORK_ROOT, { recursive: true });
  const workDir = await mkdtemp(path.join(WORK_ROOT, `${mediaJobId}-`));

  try {
    const outcomes = await Promise.allSettled(SLOT_ORDER.map((slot) => captureSlot(timeline, slot, workDir)));
    const frames: SlotFrame[] = [];
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === 'rejected') throw outcome.reason;
      if (outcome.value) frames.push({ slot: SLOT_ORDER[index], capture: outcome.value });
    }

    return frames;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Render up to three JPEG candidate thumbnails (start / middle / end) and
 * persist them on the asset. The chosen `thumbnailUrl` is the first non-black
 * candidate in middle → start → end order. Each frame is read from storage
 * with range requests, so a video is never downloaded whole.
 */
export async function processGenerateThumbnail(rawData: unknown): Promise<ThumbnailResult> {
  const payload: TGenerateThumbnailPayload = ZGenerateThumbnailPayload.parse(rawData);
  const { mediaJobId, assetId, storageKey, actorContext, markJobCompleteOnSuccess } = payload;

  const existing = await getJobStep(DOMAIN, mediaJobId, STEP_KEY);
  if (existing?.status === 'completed' && existing.result) {
    log.info('generate-thumbnail-skip', { mediaJobId, reason: 'ledger-completed' });
    return existing.result as unknown as ThumbnailResult;
  }

  await throwIfCancelRequested(mediaJobId);
  await updateMediaJob(mediaJobId, { stage: 'thumbnailing', progressPercent: 35 });
  await upsertJobStep({
    domain: DOMAIN,
    runId: mediaJobId,
    stepKey: STEP_KEY,
    status: 'running',
    startedAt: new Date().toISOString(),
    attempt: (existing?.attempt ?? 0) + 1
  });

  const asset = await getAssetById(assetId, actorContext.organizationId);

  try {
    const timeline = storageKey.endsWith('.m3u8')
      ? await hlsTimeline(storageKey)
      : await fileTimeline(storageKey, asset?.durationSeconds);

    await throwIfCancelRequested(mediaJobId);
    const frames = await captureFrames(timeline, mediaJobId);

    await throwIfCancelRequested(mediaJobId);
    const uploads = await Promise.all(frames.map((frame) => uploadCandidate(assetId, frame)));

    if (uploads.length === 0 && markJobCompleteOnSuccess) {
      throw new Error(`No frame could be captured from ${storageKey}`);
    }

    const candidateUrls = uploads.map((u) => u.url);
    const chosen = uploads.find((u) => !u.isBlack) ?? null;
    const publicUrl = chosen?.url ?? null;

    const result: ThumbnailResult = {
      bucket: mediaBucket(),
      candidates: uploads.map((u) => ({ slot: u.slot, url: u.url })),
      publicUrl
    };

    if (uploads.length > 0) {
      await updateAsset(assetId, actorContext.organizationId, {
        thumbnailUrl: publicUrl,
        thumbnailCandidates: candidateUrls
      });
    }

    await upsertJobStep({
      domain: DOMAIN,
      runId: mediaJobId,
      stepKey: STEP_KEY,
      status: 'completed',
      finishedAt: new Date().toISOString(),
      result: result as unknown as Record<string, unknown>
    });

    await updateMediaJob(mediaJobId, {
      stage: 'thumbnailed',
      progressPercent: markJobCompleteOnSuccess ? 100 : 60,
      ...(markJobCompleteOnSuccess ? { status: 'completed' as const } : {})
    });

    log.info('generate-thumbnail-done', {
      mediaJobId,
      candidateCount: uploads.length,
      hasNonBlackChoice: Boolean(chosen)
    });
    return result;
  } catch (error) {
    log.error('generate-thumbnail-failed', { mediaJobId, error: errorMessage(error) });
    await upsertJobStep({
      domain: DOMAIN,
      runId: mediaJobId,
      stepKey: STEP_KEY,
      status: 'failed',
      finishedAt: new Date().toISOString(),
      error: { code: 'THUMBNAIL_FAILED', message: errorMessage(error) }
    });
    throw error;
  }
}
