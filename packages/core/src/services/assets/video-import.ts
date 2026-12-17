import { createHash, randomUUID } from 'node:crypto';

import { db } from '@cio/db/drizzle';
import {
  deletePendingVideoImport,
  deleteStaleVideoImport,
  getAssetById,
  listStaleVideoImports,
  lockOrgVideoImports,
  mergeAssetMetadata,
  removeAssetMetadataKey,
  updateAsset,
  type TVideoImportCursor
} from '@cio/db/queries/assets';
import { isVideoImportJobLive } from '@cio/jobs';
import { AppError, ErrorCodes, type AppErrorStatusCode } from '@cio/utils/errors';
import {
  buildGoogleDriveDownloadUrl,
  parseGoogleDriveFileLink,
  readContentDispositionFileName,
  readUrlFileName,
  resolveVideoFileType,
  VIDEO_EXTENSION_BY_MIME_TYPE,
  type TVideoMimeType
} from '@cio/utils/functions';

import { env } from '../../config/env';
import { getUploadLimits } from '../../config/upload-limits';
import { abortUnfinishedVideoUploads, deleteVideoObject, uploadStreamToVideoBucket } from '../../utils/s3';
import {
  ByteLimitStream,
  OutboundDownloadError,
  openGuardedDownload,
  toBodyReadError,
  type TGuardedDownload,
  type TGuardedDownloadOptions
} from '../../utils/outbound-url/download';
import type { TOutboundUrlPolicy } from '../../utils/outbound-url/guard';
import { completeVideoUpload, describeUnacceptedVideoStages, VIDEO_IMPORT_METADATA_KEY } from './video-upload';

/** Imports an organization may have queued or downloading at once. */
export const MAX_PENDING_VIDEO_IMPORTS = 5;

/** An import untouched for this long is removed, unless its job is still queued or running. */
export const VIDEO_IMPORT_STALE_AFTER_MS = 3 * 60 * 60 * 1000;

/** How many stale-import pages one sweep examines, bounding its work when live imports fill the oldest rows. */
export const VIDEO_IMPORT_REAP_MAX_PAGES = 10;

/** The longest a single download may take before it is abandoned. */
export const VIDEO_IMPORT_MAX_DURATION_MS = 2 * 60 * 60 * 1000;

const USER_AGENT = 'ClassroomIO-Media-Import/1.0';
const SOURCE_EXTENSIONS = ['mp4', 'mov', 'avi', 'mkv'] as const;

const PROBE_TIMEOUTS = { openTimeoutMs: 10_000, idleTimeoutMs: 10_000 };
const DOWNLOAD_TIMEOUTS = { openTimeoutMs: 30_000, idleTimeoutMs: 60_000 };
const TITLE_MAX_LENGTH = 255;

export type TVideoImportState = 'queued' | 'downloading';

export type TVideoImportMetadata = {
  state: TVideoImportState;
  sourceHost: string;
  sourceHash: string;
  startedAt: string;
  attemptId?: string;
};

export type TVideoImportSource = {
  mimeType: TVideoMimeType;
  /** The file name the source gave, from Content-Disposition or the final URL, when it gave one. */
  fileName: string | null;
  /** The declared size, when the source declared one. */
  byteSize: number | null;
};

/**
 * An import failure with the public error code to report. `retryable` is false when trying again
 * cannot help, such as a blocked link, a web page instead of a video, or a file over the limit.
 */
export class VideoImportError extends AppError {
  readonly retryable: boolean;

  constructor(message: string, code: string, statusCode: AppErrorStatusCode, retryable: boolean) {
    super(message, code, statusCode);
    this.name = 'VideoImportError';
    this.retryable = retryable;
  }
}

/** Private-network links are allowed only on self-hosted installs that opt in explicitly. */
export function getVideoImportUrlPolicy(): TOutboundUrlPolicy {
  const isSelfHosted = env.PUBLIC_IS_SELFHOSTED === 'true';

  return { allowPrivateNetworks: isSelfHosted && env.MEDIA_IMPORT_ALLOW_PRIVATE_NETWORKS === 'true' };
}

/**
 * The link to download from. A Google Drive file link becomes Drive's direct download link, rebuilt
 * from the parsed file id; every other link is used as given.
 */
export function resolveVideoImportSource(rawUrl: string): string {
  const driveLink = parseGoogleDriveFileLink(rawUrl);

  return driveLink ? buildGoogleDriveDownloadUrl(driveLink) : rawUrl.trim();
}

/** The host of a link, for logs and the asset's metadata. Links themselves are never stored or logged. */
export function readVideoImportHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return 'unknown';
  }
}

function isHostOrSubdomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function describeSourceProblem(sourceUrl: string, problem: string): string {
  const host = readVideoImportHost(sourceUrl);

  if (parseGoogleDriveFileLink(sourceUrl) || isHostOrSubdomain(host, 'google.com')) {
    return `${problem} Share the Google Drive file with "Anyone with the link" and try again.`;
  }

  if (isHostOrSubdomain(host, 'zoom.us')) {
    return `${problem} In Zoom's recording settings, turn on "Allow cloud recording sharing" and turn off "Require users to authenticate before viewing cloud recordings" and "Require passcode to access shared cloud recordings".`;
  }

  return `${problem} Use a link that downloads an MP4, MOV, AVI or MKV file without signing in.`;
}

function toVideoImportError(error: unknown): VideoImportError {
  if (error instanceof VideoImportError) return error;

  if (error instanceof OutboundDownloadError) {
    if (error.kind === 'invalid' || error.kind === 'blocked') {
      return new VideoImportError(error.message, ErrorCodes.IMPORT_URL_NOT_ALLOWED, 422, false);
    }

    if (error.kind === 'too_large') {
      return new VideoImportError(describeTooLarge(), ErrorCodes.VALIDATION_ERROR, 413, false);
    }

    return new VideoImportError(error.message, ErrorCodes.IMPORT_SOURCE_UNAVAILABLE, 422, true);
  }

  if (error instanceof AppError) {
    return new VideoImportError(error.message, error.code, error.statusCode, false);
  }

  return new VideoImportError(
    error instanceof Error ? error.message : 'The video could not be imported',
    ErrorCodes.INTERNAL_ERROR,
    500,
    true
  );
}

function createEmptyFileError(sourceUrl: string): VideoImportError {
  return new VideoImportError(
    describeSourceProblem(sourceUrl, 'The link returned an empty file.'),
    ErrorCodes.IMPORT_SOURCE_NOT_VIDEO,
    422,
    false
  );
}

function describeTooLarge(): string {
  const maxMb = Math.round(getUploadLimits().videoBytes / 1024 / 1024);

  return `The video is larger than the maximum of ${maxMb}MB`;
}

function readDeclaredByteSize(download: TGuardedDownload): number | null {
  const header = download.headers['content-length'];
  const byteSize = Number(Array.isArray(header) ? header[0] : header);

  return Number.isFinite(byteSize) && byteSize >= 0 ? byteSize : null;
}

function readHeader(download: TGuardedDownload, name: string): string | undefined {
  const value = download.headers[name];

  return Array.isArray(value) ? value[0] : value;
}

/**
 * Opens the link and checks that it answers with a supported video within the size limit. The caller
 * owns the returned download and must read or abort its body.
 * @throws VideoImportError
 */
async function openVideoImportSource(
  sourceUrl: string,
  timeouts: Pick<TGuardedDownloadOptions, 'openTimeoutMs' | 'idleTimeoutMs'>
): Promise<{ download: TGuardedDownload; source: TVideoImportSource }> {
  let download: TGuardedDownload;

  try {
    download = await openGuardedDownload(sourceUrl, {
      policy: getVideoImportUrlPolicy(),
      subject: 'Link',
      userAgent: USER_AGENT,
      ...timeouts
    });
  } catch (error) {
    throw toVideoImportError(error);
  }

  try {
    if (download.status !== 200) {
      const retryable = download.status === 429 || download.status >= 500;
      const message = describeSourceProblem(sourceUrl, `The link returned HTTP ${download.status}.`);

      throw new VideoImportError(message, ErrorCodes.IMPORT_SOURCE_UNAVAILABLE, 422, retryable);
    }

    const contentType = readHeader(download, 'content-type');
    const dispositionName = readContentDispositionFileName(readHeader(download, 'content-disposition'));
    const urlName = readUrlFileName(download.finalUrl);
    const mimeType = resolveVideoFileType(contentType, dispositionName, urlName);

    if (!mimeType) {
      const problem = contentType?.toLowerCase().startsWith('text/html')
        ? 'The link returned a web page instead of the video.'
        : 'The link did not return a supported video.';

      throw new VideoImportError(
        describeSourceProblem(sourceUrl, problem),
        ErrorCodes.IMPORT_SOURCE_NOT_VIDEO,
        422,
        false
      );
    }

    const byteSize = readDeclaredByteSize(download);
    if (byteSize === 0) throw createEmptyFileError(sourceUrl);

    if (byteSize !== null && byteSize > getUploadLimits().videoBytes) {
      throw new VideoImportError(describeTooLarge(), ErrorCodes.VALIDATION_ERROR, 413, false);
    }

    const fileName = (dispositionName ?? urlName)?.slice(0, TITLE_MAX_LENGTH) ?? null;

    return { download, source: { mimeType, fileName, byteSize } };
  } catch (error) {
    download.abort();
    throw toVideoImportError(error);
  }
}

/**
 * Checks, before anything is queued, that the link answers with a supported video within the size
 * limit, then closes the connection. Reports the common mistakes (a sign-in page, an unshared Drive
 * file) while the caller is still waiting.
 * @throws VideoImportError
 */
export async function probeVideoImportSource(sourceUrl: string): Promise<TVideoImportSource> {
  const { download, source } = await openVideoImportSource(sourceUrl, PROBE_TIMEOUTS);
  download.abort();

  return source;
}

/** Identifies a link without keeping it, so a repeated request can be matched to the import it started. */
export function hashVideoImportSource(sourceUrl: string): string {
  return createHash('sha256').update(sourceUrl).digest('hex');
}

/** The metadata that marks a newly reserved asset as a queued import. */
export function buildVideoImportMetadata(sourceUrl: string): Record<string, TVideoImportMetadata> {
  const sourceHost = readVideoImportHost(sourceUrl);
  const sourceHash = hashVideoImportSource(sourceUrl);
  const startedAt = new Date().toISOString();

  return {
    [VIDEO_IMPORT_METADATA_KEY]: {
      state: 'queued',
      sourceHost,
      sourceHash,
      startedAt
    }
  };
}

export function readImportMetadata(metadata: unknown): TVideoImportMetadata | null {
  if (!metadata || typeof metadata !== 'object') return null;

  const value = (metadata as Record<string, unknown>)[VIDEO_IMPORT_METADATA_KEY];

  return value && typeof value === 'object' ? (value as TVideoImportMetadata) : null;
}

async function streamSourceToStorage(
  download: TGuardedDownload,
  storageKey: string,
  mimeType: TVideoMimeType
): Promise<number> {
  const limiter = new ByteLimitStream(getUploadLimits().videoBytes, 'The video');
  const abortController = new AbortController();
  const overallTimer = setTimeout(() => {
    const timeoutError = new VideoImportError(
      'The download took too long',
      ErrorCodes.IMPORT_SOURCE_UNAVAILABLE,
      422,
      false
    );
    download.body.destroy(timeoutError);
    abortController.abort(timeoutError);
  }, VIDEO_IMPORT_MAX_DURATION_MS);

  download.body.on('error', (error) => limiter.destroy(toBodyReadError(error, 'The link')));
  download.body.pipe(limiter);

  try {
    return await uploadStreamToVideoBucket(storageKey, limiter, mimeType, abortController.signal);
  } catch (error) {
    throw abortController.signal.aborted ? abortController.signal.reason : error;
  } finally {
    clearTimeout(overallTimer);
    download.abort();
  }
}

export type TRunVideoImportInput = {
  assetId: string;
  organizationId: string;
  actorId: string;
  sourceUrl: string;
  attemptId?: string;
};

/** Frees what an unfinished or discarded import left in storage. A failure is logged and never stops the import. */
async function clearVideoImportStorage(assetId: string): Promise<void> {
  await abortUnfinishedVideoUploads(`${assetId}/`).catch((error) => {
    console.error('clearUnfinishedUploads error:', { assetId, error });
  });

  await Promise.all(
    SOURCE_EXTENSIONS.map((extension) =>
      deleteVideoObject(`${assetId}/source.${extension}`).catch((error) => {
        console.error('clearUnfinishedUploads delete error:', { assetId, extension, error });
      })
    )
  );
}

/**
 * Downloads a queued import into the videos bucket and completes it like a direct upload, which queues
 * probing, thumbnails, transcription and the HLS encode. Skips an asset that is gone or no longer a
 * pending import, so a duplicate job does nothing, and finishes one a stopped worker had already
 * downloaded without downloading it again. A video deleted during the download leaves no file behind.
 * @throws VideoImportError
 */
export async function runVideoImport(input: TRunVideoImportInput): Promise<{ status: 'imported' | 'skipped' }> {
  const { assetId, organizationId, sourceUrl } = input;
  const asset = await getAssetById(assetId, organizationId);
  const importMetadata = readImportMetadata(asset?.metadata);

  if (!asset) {
    await clearVideoImportStorage(assetId);

    return { status: 'skipped' };
  }

  if (!importMetadata) {
    return { status: 'skipped' };
  }

  if (asset.storageKey) {
    const attemptId = input.attemptId ?? randomUUID();

    await mergeAssetMetadata(assetId, organizationId, {
      [VIDEO_IMPORT_METADATA_KEY]: { ...importMetadata, attemptId }
    });

    return finishVideoImport(input, attemptId);
  }

  if (asset.status !== 'processing') {
    return { status: 'skipped' };
  }

  if (importMetadata.state === 'downloading') {
    await clearVideoImportStorage(assetId);
  }

  const attemptId = input.attemptId ?? randomUUID();

  await mergeAssetMetadata(assetId, organizationId, {
    [VIDEO_IMPORT_METADATA_KEY]: { ...importMetadata, state: 'downloading', attemptId }
  });

  const { download, source } = await openVideoImportSource(sourceUrl, DOWNLOAD_TIMEOUTS);
  const storageKey = `${assetId}/source.${VIDEO_EXTENSION_BY_MIME_TYPE[source.mimeType]}`;
  let byteSize: number;

  try {
    byteSize = await streamSourceToStorage(download, storageKey, source.mimeType);
  } catch (error) {
    if (!(await isCurrentImportAttempt(assetId, organizationId, attemptId))) {
      return { status: 'skipped' };
    }

    await deleteVideoObject(storageKey).catch(() => undefined);
    throw toVideoImportError(error);
  }

  if (!(await isCurrentImportAttempt(assetId, organizationId, attemptId))) {
    return { status: 'skipped' };
  }

  if (byteSize === 0) {
    await deleteVideoObject(storageKey).catch(() => undefined);
    throw createEmptyFileError(sourceUrl);
  }

  const updated = await updateAsset(assetId, organizationId, {
    storageKey,
    byteSize,
    mimeType: source.mimeType
  });
  if (!updated) {
    if (await isCurrentImportAttempt(assetId, organizationId, attemptId)) {
      await deleteVideoObject(storageKey).catch((error) => {
        console.error('Failed to delete imported video for a removed asset', { assetId, storageKey, error });
      });
    }

    return { status: 'skipped' };
  }

  return finishVideoImport(input, attemptId);
}

/**
 * True when this attempt still owns the import. Each attempt writes its attempt id over the metadata
 * claim, and checks before deleting, publishing or finishing stop a superseded attempt whose claim was
 * replaced. A claim landing after the last check is not fenced. A missing import marker means the
 * import already finished and its marker was removed, or the asset is gone, so this attempt is no
 * longer current; a marker without an attempt id is a legacy import claimed before attempt ids existed.
 */
async function isCurrentImportAttempt(assetId: string, organizationId: string, attemptId: string): Promise<boolean> {
  const asset = await getAssetById(assetId, organizationId);
  const storedImport = readImportMetadata(asset?.metadata);

  if (!storedImport) return false;

  return !storedImport.attemptId || storedImport.attemptId === attemptId;
}

async function finishVideoImport(
  input: TRunVideoImportInput,
  attemptId?: string
): Promise<{ status: 'imported' | 'skipped' }> {
  const { assetId, organizationId, actorId } = input;

  if (attemptId && !(await isCurrentImportAttempt(assetId, organizationId, attemptId))) {
    return { status: 'skipped' };
  }

  let completion;
  try {
    completion = await completeVideoUpload(organizationId, actorId, assetId, 'queued');
  } catch (error) {
    throw toVideoImportError(error);
  }

  if (completion.unacceptedStages.length > 0) {
    const stages = describeUnacceptedVideoStages(completion.unacceptedStages);

    throw new VideoImportError(
      `The video was imported, but its ${stages} could not be queued. It will be retried.`,
      ErrorCodes.MEDIA_PROCESSING_NOT_QUEUED,
      503,
      true
    );
  }

  if (attemptId && !(await isCurrentImportAttempt(assetId, organizationId, attemptId))) {
    return { status: 'skipped' };
  }

  await removeAssetMetadataKey(assetId, organizationId, VIDEO_IMPORT_METADATA_KEY);

  return { status: 'imported' };
}

/**
 * Removes an import that will not finish: its asset row, if it is still a pending import, and any
 * file written for it. A completed video is never removed, and with `untouchedSince` neither is an import a worker
 * has picked up since. Returns whether a row was deleted.
 */
export async function discardVideoImport(
  assetId: string,
  organizationId: string,
  untouchedSince?: string,
  expectedAttemptId?: string
): Promise<boolean> {
  const deleted = await deletePendingVideoImport(assetId, organizationId, untouchedSince, undefined, expectedAttemptId);
  if (!deleted) return false;

  await clearVideoImportStorage(assetId);

  return true;
}

/**
 * Removes an import after its final failure, unless the same link was accepted again meanwhile: a live
 * replacement job keeps the row, and the delete only matches the row as read here, so a re-acceptance
 * that refreshed it after the read is not removed either.
 */
export async function discardFailedVideoImport(
  assetId: string,
  organizationId: string,
  expectedAttemptId?: string
): Promise<boolean> {
  const asset = await getAssetById(assetId, organizationId);
  if (!asset?.updatedAt) return false;

  if (expectedAttemptId && readImportMetadata(asset.metadata)?.attemptId !== expectedAttemptId) return false;

  if (await isVideoImportJobLive(assetId)) return false;

  const updatedAtMs = Date.parse(asset.updatedAt);
  if (Number.isNaN(updatedAtMs)) return false;

  const untouchedSince = new Date(updatedAtMs + 1).toISOString();

  return discardVideoImport(assetId, organizationId, untouchedSince, expectedAttemptId);
}

function isUnfinishedVideoImport(asset: Awaited<ReturnType<typeof getAssetById>>): boolean {
  if (!asset) return false;

  return asset.kind === 'video' && asset.status === 'processing' && readImportMetadata(asset.metadata) !== null;
}

async function removeStaleVideoImport(assetId: string, organizationId: string, cutoffIso: string): Promise<boolean> {
  const deleted = await db.transaction(async (tx) => {
    await lockOrgVideoImports(organizationId, tx);

    const asset = await getAssetById(assetId, organizationId, tx);
    if (!isUnfinishedVideoImport(asset) || !asset?.updatedAt) return false;
    if (Date.parse(asset.updatedAt) >= Date.parse(cutoffIso)) return false;

    if (await isVideoImportJobLive(assetId)) return false;

    const removed = asset.storageKey
      ? await deleteStaleVideoImport(assetId, organizationId, cutoffIso, tx)
      : await deletePendingVideoImport(assetId, organizationId, cutoffIso, tx);

    return Boolean(removed);
  });

  if (deleted) await clearVideoImportStorage(assetId);

  return deleted;
}

/**
 * Removes imports untouched for longer than {@link VIDEO_IMPORT_STALE_AFTER_MS} whose job is lost,
 * since those never reach the worker's failure handler. An import whose job is queued, waiting to retry or
 * running is kept, however old it is. Pages past live imports up to {@link VIDEO_IMPORT_REAP_MAX_PAGES} pages,
 * revalidating each removal under the organization's import lock. Returns the ids it removed.
 */
export async function reapStaleVideoImports(
  now: number = Date.now(),
  limit = 100,
  maxPages: number = VIDEO_IMPORT_REAP_MAX_PAGES
): Promise<string[]> {
  const cutoffIso = new Date(now - VIDEO_IMPORT_STALE_AFTER_MS).toISOString();
  const removed: string[] = [];
  let cursor: TVideoImportCursor | undefined;

  for (let page = 0; page < maxPages; page++) {
    const stale = cursor
      ? await listStaleVideoImports(cutoffIso, limit, cursor)
      : await listStaleVideoImports(cutoffIso, limit);

    for (const asset of stale) {
      if (await removeStaleVideoImport(asset.id, asset.organizationId, cutoffIso)) {
        removed.push(asset.id);
      }
    }

    if (stale.length < limit) break;

    const last = stale[stale.length - 1];
    if (!last.updatedAt) break;

    cursor = { updatedAt: last.updatedAt, id: last.id };
  }

  return removed;
}
