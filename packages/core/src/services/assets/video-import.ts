import { createHash, randomUUID } from 'node:crypto';

import { db } from '@cio/db/drizzle';
import {
  countDownloadingVideoImports,
  deletePendingVideoImport,
  getAssetById,
  listStaleVideoImports,
  lockOrgVideoImports,
  patchVideoImportMarker,
  recordVideoImportSource,
  type TVideoImportCursor
} from '@cio/db/queries/assets';
import { isVideoImportJobLive, withQueueDeadline } from '@cio/jobs';
import { AppError, ErrorCodes, type AppErrorStatusCode } from '@cio/utils/errors';
import {
  buildGoogleDriveDownloadUrl,
  isGoogleDriveHostLink,
  parseGoogleDriveFileLink,
  readContentDispositionFileName,
  readUrlFileName,
  resolveVideoFileType,
  VIDEO_EXTENSION_BY_MIME_TYPE,
  type TVideoMimeType
} from '@cio/utils/functions';

import { env } from '../../config/env';
import { getStorageConfig } from '../../config/storage';
import { getUploadLimits } from '../../config/upload-limits';
import { abortUnfinishedVideoUploads, deleteVideoObject, uploadStreamToVideoBucket } from '../../utils/s3';
import {
  assertDownloadUrlShape,
  ByteLimitStream,
  OutboundDownloadError,
  openGuardedDownload,
  toBodyReadError,
  type TGuardedDownload,
  type TGuardedDownloadOptions
} from '../../utils/outbound-url/download';
import type { TOutboundUrlPolicy } from '../../utils/outbound-url/guard';
import { queueAssetStorageCleanup } from './assets';
import { completeVideoUpload, describeUnacceptedVideoStages, VIDEO_IMPORT_METADATA_KEY } from './video-upload';

/** Imports an organization may have queued or downloading at once. */
export const MAX_PENDING_VIDEO_IMPORTS = 5;

/** An import untouched for this long is removed or resumed by the sweep, unless its job is still queued or running. */
export const VIDEO_IMPORT_STALE_AFTER_MS = 3 * 60 * 60 * 1000;

/** How many stale-import pages one sweep examines, bounding its work when live imports fill the oldest rows. */
export const VIDEO_IMPORT_REAP_MAX_PAGES = 10;

/** How long one sweep keeps picking up stale imports. A later sweep takes the rest, so other maintenance jobs get their turn. */
export const VIDEO_IMPORT_REAP_BUDGET_MS = 60_000;

/**
 * How long the sweep waits for one downloaded import's processing to be queued again before moving on. Queueing reads
 * and writes the database and makes several calls to the job queue, which waits out a Redis outage instead of failing.
 */
const VIDEO_IMPORT_RESUME_DEADLINE_MS = 15_000;

/** The longest a single download may take before it is abandoned. */
export const VIDEO_IMPORT_MAX_DURATION_MS = 2 * 60 * 60 * 1000;

/** Imports one organization may download at once. Its other imports wait, so it can't fill every worker's download slots. */
export const MAX_CONCURRENT_VIDEO_IMPORT_DOWNLOADS_PER_ORG = 1;

/** A download claim older than the longest download, plus time to open the link, belongs to a worker that stopped. */
const VIDEO_IMPORT_DOWNLOAD_CLAIM_TTL_MS = VIDEO_IMPORT_MAX_DURATION_MS + 15 * 60 * 1000;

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
  /** Set each time the import is queued, so a failed job only cleans up the request it was queued for. */
  attemptId?: string;
  /** Set each time a worker starts the import. It names the file the run writes, and only its holder can publish one. */
  executionId?: string;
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

const VIDEO_FORMATS = 'MP4, MOV, AVI or MKV';
const DRIVE_SHARING_HINT =
  'Share the file, or the folder it is in, with "Anyone with the link". In a Google Workspace account, sharing with people in your organization is not enough.';
const ZOOM_SETTINGS_HINT =
  'In Zoom\'s recording settings, turn on "Allow cloud recording sharing" and turn off "Require users to authenticate before viewing cloud recordings" and "Require passcode to access shared cloud recordings".';
const LINK_HINT = `Use a link that downloads an ${VIDEO_FORMATS} file without signing in.`;

/** Why a link did not answer with a usable video. */
export type TVideoImportRejection =
  | { kind: 'not_drive_file' }
  | { kind: 'status'; status: number }
  | { kind: 'web_page'; finalUrl: string }
  | { kind: 'not_video' }
  | { kind: 'empty' };

type TVideoImportProvider = 'google' | 'zoom' | 'other';

function readVideoImportProvider(sourceUrl: string): TVideoImportProvider {
  const host = readVideoImportHost(sourceUrl);

  if (isGoogleDriveHostLink(sourceUrl) || isHostOrSubdomain(host, 'google.com')) return 'google';
  if (isHostOrSubdomain(host, 'zoom.us')) return 'zoom';

  return 'other';
}

function describeStatus(provider: TVideoImportProvider, status: number): string {
  if (status === 429 || status >= 500) return `The link returned HTTP ${status}. Try again later.`;

  if (provider === 'google') {
    return status === 404
      ? `Google could not find the file, or it is not shared publicly. ${DRIVE_SHARING_HINT}`
      : `Google returned HTTP ${status}. ${DRIVE_SHARING_HINT}`;
  }

  if (provider === 'zoom') return `The link returned HTTP ${status}. ${ZOOM_SETTINGS_HINT}`;

  return `The link returned HTTP ${status}. ${LINK_HINT}`;
}

function describeWebPage(provider: TVideoImportProvider, finalUrl: string): string {
  if (provider === 'google') {
    const finalHost = readVideoImportHost(finalUrl);

    if (isHostOrSubdomain(finalHost, 'accounts.google.com')) {
      return `Google asked to sign in, so the file is not shared publicly. ${DRIVE_SHARING_HINT}`;
    }

    return `Google returned a page instead of the file. Check that the file is an ${VIDEO_FORMATS} video. ${DRIVE_SHARING_HINT}`;
  }

  if (provider === 'zoom') return `Zoom returned a web page instead of the recording. ${ZOOM_SETTINGS_HINT}`;

  return `The link returned a web page instead of the video. ${LINK_HINT}`;
}

/** The message for a link that did not answer with a usable video, naming the likely cause for its host. */
export function describeVideoImportRejection(sourceUrl: string, rejection: TVideoImportRejection): string {
  const provider = readVideoImportProvider(sourceUrl);

  switch (rejection.kind) {
    case 'not_drive_file':
      return "This is not a link to a Google Drive file. Use the file's Web Content Link. When testing a Zap, test with a real file: Zapier's sample data has no real file behind it.";
    case 'status':
      return describeStatus(provider, rejection.status);
    case 'web_page':
      return describeWebPage(provider, rejection.finalUrl);
    case 'not_video':
      return `The file is not a video. Use an ${VIDEO_FORMATS} file.`;
    case 'empty':
      return 'The link returned an empty file. Check that the recording has finished uploading, then try again.';
  }
}

function createRejectionError(
  sourceUrl: string,
  rejection: TVideoImportRejection,
  code: string,
  retryable: boolean
): VideoImportError {
  const message = describeVideoImportRejection(sourceUrl, rejection);

  return new VideoImportError(message, code, 422, retryable);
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
  return createRejectionError(sourceUrl, { kind: 'empty' }, ErrorCodes.IMPORT_SOURCE_NOT_VIDEO, false);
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
  const policy = getVideoImportUrlPolicy();

  try {
    assertDownloadUrlShape(sourceUrl, { policy, subject: 'Link' });
  } catch (error) {
    throw toVideoImportError(error);
  }

  if (isGoogleDriveHostLink(sourceUrl) && !parseGoogleDriveFileLink(sourceUrl)) {
    throw createRejectionError(sourceUrl, { kind: 'not_drive_file' }, ErrorCodes.IMPORT_SOURCE_NOT_VIDEO, false);
  }

  let download: TGuardedDownload;

  try {
    download = await openGuardedDownload(sourceUrl, {
      policy,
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
      const rejection = { kind: 'status', status: download.status } as const;

      throw createRejectionError(sourceUrl, rejection, ErrorCodes.IMPORT_SOURCE_UNAVAILABLE, retryable);
    }

    const contentType = readHeader(download, 'content-type');
    const dispositionName = readContentDispositionFileName(readHeader(download, 'content-disposition'));
    const urlName = readUrlFileName(download.finalUrl);
    const mimeType = resolveVideoFileType(contentType, dispositionName, urlName);

    if (!mimeType) {
      const isWebPage = contentType?.toLowerCase().startsWith('text/html') ?? false;
      const rejection: TVideoImportRejection = isWebPage
        ? { kind: 'web_page', finalUrl: download.finalUrl }
        : { kind: 'not_video' };

      throw createRejectionError(sourceUrl, rejection, ErrorCodes.IMPORT_SOURCE_NOT_VIDEO, false);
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

function importFilePrefix(assetId: string, executionId: string): string {
  return `${assetId}/import-${executionId}`;
}

type TVideoImportOwner = { assetId: string; organizationId: string };

/**
 * Deletes files no run can publish any more and aborts unfinished uploads under `unfinishedUploadPrefix`. Whatever
 * storage refuses is handed to the storage cleanup job, or kept as a dead letter when that job can't be queued,
 * since the import may not remember it later. A failure never stops the import.
 */
async function freeVideoImportStorage(
  owner: TVideoImportOwner,
  storageKeys: string[],
  unfinishedUploadPrefix?: string
): Promise<void> {
  const failedKeys: string[] = [];
  const failedPrefixes: string[] = [];

  if (unfinishedUploadPrefix) {
    await abortUnfinishedVideoUploads(unfinishedUploadPrefix).catch((error) => {
      console.error('freeVideoImportStorage error:', { unfinishedUploadPrefix, error });
      failedPrefixes.push(unfinishedUploadPrefix);
    });
  }

  await Promise.all(
    storageKeys.map((storageKey) =>
      deleteVideoObject(storageKey).catch((error) => {
        console.error('freeVideoImportStorage error:', { storageKey, error });
        failedKeys.push(storageKey);
      })
    )
  );

  if (failedKeys.length === 0 && failedPrefixes.length === 0) return;

  const bucket = getStorageConfig().bucketVideos;

  await queueAssetStorageCleanup({
    ...owner,
    prefixes: [],
    keys: failedKeys.map((key) => ({ bucket, key })),
    unfinishedVideoUploadPrefixes: failedPrefixes
  });
}

/** The files one run of an import may have written, or only its unfinished uploads when the run is not known. */
function videoImportRunLeftovers(assetId: string, executionId?: string): { keys: string[]; uploadPrefix: string } {
  if (!executionId) return { keys: [], uploadPrefix: `${assetId}/` };

  const prefix = importFilePrefix(assetId, executionId);
  const keys = SOURCE_EXTENSIONS.map((extension) => `${prefix}.${extension}`);

  return { keys, uploadPrefix: prefix };
}

/** Frees what one run of an import left in storage, or only the unfinished uploads when the run is not known. */
async function clearVideoImportStorage(owner: TVideoImportOwner, executionId?: string): Promise<void> {
  const { keys, uploadPrefix } = videoImportRunLeftovers(owner.assetId, executionId);

  await freeVideoImportStorage(owner, keys, uploadPrefix);
}

/**
 * Hands what one run of an import left in storage to the storage cleanup queue instead of deleting it here, for a
 * caller that must not wait on storage, such as the stale-import sweep on the single-slot maintenance worker.
 */
async function queueVideoImportStorageClear(owner: TVideoImportOwner, executionId?: string): Promise<void> {
  const { keys, uploadPrefix } = videoImportRunLeftovers(owner.assetId, executionId);
  const bucket = getStorageConfig().bucketVideos;
  const bucketKeys = keys.map((key) => ({ bucket, key }));

  await queueAssetStorageCleanup({
    ...owner,
    prefixes: [],
    keys: bucketKeys,
    unfinishedVideoUploadPrefixes: [uploadPrefix]
  });
}

/**
 * Claims the import for one run, under the organization's import lock. While another of the organization's imports
 * is downloading, claims nothing and returns `waiting`. An import whose file is already stored has nothing to
 * download, so it is claimed without waiting. `asset` is null when the import is gone.
 */
async function claimVideoImportRun(
  assetId: string,
  organizationId: string,
  patch: Pick<TVideoImportMetadata, 'state' | 'attemptId' | 'executionId'>
) {
  return db.transaction(async (tx) => {
    await lockOrgVideoImports(organizationId, tx);

    const current = await getAssetById(assetId, organizationId, tx);
    if (current && !current.storageKey) {
      const claimedSince = new Date(Date.now() - VIDEO_IMPORT_DOWNLOAD_CLAIM_TTL_MS).toISOString();
      const downloading = await countDownloadingVideoImports(organizationId, assetId, claimedSince, tx);

      if (downloading >= MAX_CONCURRENT_VIDEO_IMPORT_DOWNLOADS_PER_ORG) return { kind: 'waiting' as const };
    }

    const asset = await patchVideoImportMarker(assetId, organizationId, patch, tx);

    return { kind: 'claimed' as const, asset };
  });
}

/**
 * Downloads a queued import into the videos bucket and completes it like a direct upload, which queues
 * probing, thumbnails, transcription and the HLS encode. Skips an asset that is gone or no longer a
 * pending import, so a duplicate job does nothing, and finishes one a stopped worker had already
 * downloaded without downloading it again. Each run writes its own file and removes it unless that file was
 * published. It also clears what the run it replaces left, but never a published file, and a replaced run
 * can't touch a newer run's file. A video deleted during the download leaves none. Returns `waiting`, having
 * claimed nothing, while the organization is downloading another import.
 * @throws VideoImportError
 */
export async function runVideoImport(
  input: TRunVideoImportInput
): Promise<{ status: 'imported' | 'skipped' | 'waiting' }> {
  const { assetId, organizationId, sourceUrl } = input;
  const asset = await getAssetById(assetId, organizationId);
  const importMetadata = readImportMetadata(asset?.metadata);

  if (!asset) {
    await clearVideoImportStorage({ assetId, organizationId });

    return { status: 'skipped' };
  }

  if (!importMetadata) {
    return { status: 'skipped' };
  }

  if (!asset.storageKey && asset.status !== 'processing') {
    return { status: 'skipped' };
  }

  const executionId = randomUUID();
  const attemptId = input.attemptId ?? importMetadata.attemptId;

  const claim = await claimVideoImportRun(assetId, organizationId, { state: 'downloading', attemptId, executionId });
  if (claim.kind === 'waiting') return { status: 'waiting' };

  const claimed = claim.asset;
  if (!claimed) return { status: 'skipped' };
  if (claimed.storageKey) return finishVideoImport(input);

  if (importMetadata.executionId) {
    await clearVideoImportStorage({ assetId, organizationId }, importMetadata.executionId);
  }

  const { download, source } = await openVideoImportSource(sourceUrl, DOWNLOAD_TIMEOUTS);
  const storageKey = `${importFilePrefix(assetId, executionId)}.${VIDEO_EXTENSION_BY_MIME_TYPE[source.mimeType]}`;
  let byteSize: number;

  try {
    byteSize = await streamSourceToStorage(download, storageKey, source.mimeType);
    if (byteSize === 0) throw createEmptyFileError(sourceUrl);
  } catch (error) {
    await freeVideoImportStorage({ assetId, organizationId }, [storageKey]);

    if (!(await isCurrentImportExecution(assetId, organizationId, executionId))) {
      return { status: 'skipped' };
    }

    throw toVideoImportError(error);
  }

  const recorded = await recordVideoImportSource(assetId, organizationId, executionId, {
    storageKey,
    byteSize,
    mimeType: source.mimeType
  });
  if (!recorded) {
    await freeVideoImportStorage({ assetId, organizationId }, [storageKey]);

    return { status: 'skipped' };
  }

  return finishVideoImport(input);
}

/** True while this run's claim is the one stored on the import. False once it was taken over, finished or deleted. */
async function isCurrentImportExecution(
  assetId: string,
  organizationId: string,
  executionId: string
): Promise<boolean> {
  const asset = await getAssetById(assetId, organizationId);

  return readImportMetadata(asset?.metadata)?.executionId === executionId;
}

async function finishVideoImport(input: TRunVideoImportInput): Promise<{ status: 'imported' }> {
  const { assetId, organizationId, actorId } = input;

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

  return { status: 'imported' };
}

/**
 * Removes an import that will not finish: its asset row, if it is still a pending import, and any
 * file its last run wrote. A completed video is never removed, and with `untouchedSince` neither is an import a worker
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

  await clearVideoImportStorage({ assetId, organizationId }, readImportMetadata(deleted.metadata)?.executionId);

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

  const isUnsettled =
    asset.status === 'processing' ||
    ((asset.status === 'active' || asset.status === 'failed') && asset.storageKey !== null);

  return asset.kind === 'video' && isUnsettled && readImportMetadata(asset.metadata) !== null;
}

type TStaleVideoImportOutcome = 'removed' | 'resumed' | 'kept';

async function settleStaleVideoImport(
  assetId: string,
  organizationId: string,
  cutoffIso: string
): Promise<TStaleVideoImportOutcome> {
  const { removed, downloaded } = await db.transaction(async (tx) => {
    await lockOrgVideoImports(organizationId, tx);

    const asset = await getAssetById(assetId, organizationId, tx);
    const isStale = isUnfinishedVideoImport(asset) && isUntouchedSince(asset?.updatedAt, cutoffIso);
    if (!isStale) return { removed: null, downloaded: null };

    const isLive = await withQueueDeadline(isVideoImportJobLive(assetId), 'stale video import live check');
    if (isLive) return { removed: null, downloaded: null };

    if (asset?.storageKey) return { removed: null, downloaded: asset };

    const deleted = await deletePendingVideoImport(assetId, organizationId, cutoffIso, tx);

    return { removed: deleted, downloaded: null };
  });

  if (downloaded) {
    const resumed = resumeDownloadedVideoImport(assetId, organizationId, downloaded.createdByProfileId);

    return withQueueDeadline(resumed, 'stale video import resume', VIDEO_IMPORT_RESUME_DEADLINE_MS);
  }

  if (!removed) return 'kept';

  await queueVideoImportStorageClear({ assetId, organizationId }, readImportMetadata(removed.metadata)?.executionId);

  return 'removed';
}

function isUntouchedSince(updatedAt: string | null | undefined, cutoffIso: string): boolean {
  return updatedAt ? Date.parse(updatedAt) < Date.parse(cutoffIso) : false;
}

async function resumeDownloadedVideoImport(
  assetId: string,
  organizationId: string,
  actorId: string | null
): Promise<TStaleVideoImportOutcome> {
  const { unacceptedStages } = await completeVideoUpload(organizationId, actorId, assetId, 'queued');

  return unacceptedStages.length === 0 ? 'resumed' : 'kept';
}

/**
 * Settles imports untouched for longer than {@link VIDEO_IMPORT_STALE_AFTER_MS} whose job is no longer live. One that
 * never finished downloading is removed, and what its last run left in storage is handed to the storage cleanup queue,
 * so the sweep itself never waits on storage. One whose video is already stored is never removed, because a lesson may use it: its processing is queued again. An import whose
 * job is queued, waiting to retry or running is left alone, however old it is. Pages past live imports up to
 * {@link VIDEO_IMPORT_REAP_MAX_PAGES} pages, revalidating each one under the organization's import lock, and stops
 * starting new ones after {@link VIDEO_IMPORT_REAP_BUDGET_MS}. Every wait on the job queue has a deadline, so a stalled
 * Redis never holds the maintenance worker or the organization's lock: an import it could not check or resume is kept
 * for the next sweep, and the files of one it already removed become a dead letter.
 */
export async function reapStaleVideoImports(
  now: number = Date.now(),
  limit = 100,
  maxPages: number = VIDEO_IMPORT_REAP_MAX_PAGES
): Promise<{ removed: string[]; resumed: string[] }> {
  const cutoffIso = new Date(now - VIDEO_IMPORT_STALE_AFTER_MS).toISOString();
  const removed: string[] = [];
  const resumed: string[] = [];
  const deadline = Date.now() + VIDEO_IMPORT_REAP_BUDGET_MS;
  let cursor: TVideoImportCursor | undefined;

  for (let page = 0; page < maxPages; page++) {
    const stale = cursor
      ? await listStaleVideoImports(cutoffIso, limit, cursor)
      : await listStaleVideoImports(cutoffIso, limit);

    for (const asset of stale) {
      if (Date.now() >= deadline) return { removed, resumed };

      const outcome = await settleStaleVideoImport(asset.id, asset.organizationId, cutoffIso).catch((error) => {
        console.error('settleStaleVideoImport error:', { assetId: asset.id, error });

        return 'kept' as const;
      });

      if (outcome === 'removed') removed.push(asset.id);
      if (outcome === 'resumed') resumed.push(asset.id);
    }

    if (stale.length < limit) break;

    const last = stale[stale.length - 1];
    if (!last.updatedAt) break;

    cursor = { updatedAt: last.updatedAt, id: last.id };
  }

  return { removed, resumed };
}
