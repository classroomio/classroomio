import type {
  TEncoderFail,
  TEncoderFinalize,
  TEncoderPresignOutputs,
  TEncoderProgress
} from '@cio/utils/validation/assets';

import { failConvertingAsset, finalizeServerHls, getAssetById, touchConvertingAsset } from '@cio/db/queries/assets';
import { recordDeadLetterJob } from '@cio/db/queries';
import { JOB_NAMES, QUEUE_NAMES } from '@cio/jobs';
import { generateUploadPresignedUrl } from '@cio/core/utils/s3';
import { getStorageConfig } from '@cio/core/config/storage';
import { AppError, ErrorCodes } from '@api/utils/errors';

/** The only object types an encoder may write. */
const OUTPUT_CONTENT_TYPES: Record<string, string> = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
  '.m4s': 'video/iso.segment',
  '.mp4': 'video/mp4'
};

function outputContentType(path: string): string {
  const dot = path.lastIndexOf('.');
  const extension = dot === -1 ? '' : path.slice(dot).toLowerCase();
  const contentType = OUTPUT_CONTENT_TYPES[extension];

  if (!contentType) {
    throw new AppError(`Encoder may not write "${extension || path}"`, ErrorCodes.VALIDATION_ERROR, 400);
  }

  return contentType;
}

function assertCurrentAttempt(asset: { hlsAttempt: number }, attempt: number): void {
  if (asset.hlsAttempt !== attempt) {
    throw new AppError('This encoder attempt has been superseded', ErrorCodes.CONFLICT, 409);
  }
}

async function assertEncodableAsset(assetId: string, orgId: string, attempt: number) {
  const asset = await getAssetById(assetId, orgId);
  if (!asset) {
    throw new AppError('Asset not found', ErrorCodes.NOT_FOUND, 404);
  }

  assertCurrentAttempt(asset, attempt);

  if (asset.hlsManifestKey) {
    throw new AppError('Asset already has an HLS manifest', ErrorCodes.VALIDATION_ERROR, 409);
  }

  return asset;
}

/**
 * Presign the encoder's output objects. Paths are forced under the asset's own
 * prefix and restricted to playlist and segment types, so a compromised encoder
 * can neither write elsewhere in the bucket nor plant another file type.
 */
export async function presignEncoderOutputsService(
  assetId: string,
  orgId: string,
  attempt: number,
  payload: TEncoderPresignOutputs
): Promise<Record<string, string>> {
  await assertEncodableAsset(assetId, orgId, attempt);

  const bucket = getStorageConfig().bucketVideos;
  const entries = await Promise.all(
    payload.paths.map(async (path) => {
      const url = await generateUploadPresignedUrl(`${assetId}/${path}`, bucket, outputContentType(path));

      return [path, url] as const;
    })
  );

  return Object.fromEntries(entries);
}

export async function recordEncoderProgressService(
  assetId: string,
  orgId: string,
  attempt: number,
  payload: TEncoderProgress
): Promise<void> {
  await assertEncodableAsset(assetId, orgId, attempt);

  const stillOwned = await touchConvertingAsset(assetId, orgId, attempt);
  if (!stillOwned) {
    throw new AppError('Asset is no longer converting', ErrorCodes.CONFLICT, 409);
  }

  console.info('HLS encoder progress', { assetId, stage: payload.stage, percent: payload.percent });
}

export async function finalizeEncoderOutputService(
  assetId: string,
  orgId: string,
  attempt: number,
  payload: TEncoderFinalize
): Promise<void> {
  await assertEncodableAsset(assetId, orgId, attempt);

  const finalized = await finalizeServerHls(assetId, orgId, attempt, {
    manifestKey: `${assetId}/${payload.manifestPath}`,
    audioKey: payload.audioPath ? `${assetId}/${payload.audioPath}` : null,
    metadata: {
      format: 'hls',
      hlsRenditions: payload.renditions,
      hls1080Status: payload.renditions.includes('p1080') ? 'ready' : 'none',
      sourceWidth: payload.sourceWidth,
      sourceHeight: payload.sourceHeight,
      durationSeconds: payload.durationSeconds,
      videoCodec: 'avc',
      audioCodec: payload.audioPath ? 'aac' : null,
      hlsEncodedBy: 'server'
    }
  });

  if (!finalized) {
    throw new AppError('Asset was no longer converting when finalizing', ErrorCodes.CONFLICT, 409);
  }
}

export async function failEncoderJobService(
  assetId: string,
  orgId: string,
  attempt: number,
  payload: TEncoderFail
): Promise<void> {
  const asset = await getAssetById(assetId, orgId);
  if (!asset) {
    throw new AppError('Asset not found', ErrorCodes.NOT_FOUND, 404);
  }

  assertCurrentAttempt(asset, attempt);

  const failed = await failConvertingAsset(assetId, orgId, attempt);
  if (!failed) {
    throw new AppError('Asset is no longer converting', ErrorCodes.CONFLICT, 409);
  }

  console.error('HLS encoder reported failure', { assetId, reason: payload.reason });

  // Recorded alongside other job failures rather than left as a log line: the
  // raw upload still plays, so nobody notices a failed ladder on their own.
  await recordDeadLetterJob({
    organizationId: orgId,
    domain: 'media',
    runId: null,
    queueName: QUEUE_NAMES.mediaHls,
    jobName: JOB_NAMES.mediaHls.hlsEncode,
    bullmqJobId: null,
    payload: { assetId },
    error: { code: 'HLS_ENCODE_FAILED', message: payload.reason },
    attempts: 1
  }).catch((error) => {
    console.error('Failed to record HLS encoder failure', { assetId, error });
  });
}
