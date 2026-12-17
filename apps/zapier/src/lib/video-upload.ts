import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import type { HttpResponse, RawHttpResponse, ZObject } from 'zapier-platform-core';
import type {
  TPublicApiAssetUploadResponse,
  TPublicApiCompleteAssetUploadResponse,
  TPublicApiCreateAsset
} from '@cio/utils/validation/public-api';
import {
  readContentDispositionFileName,
  readUrlFileName,
  resolveVideoFileType
} from '@cio/utils/functions/video-file-type';

import { apiRoute } from './api';
import { readErrorReason } from './errors';
import { throwApiErrors } from './http';

type VideoMimeType = TPublicApiCreateAsset['mimeType'];

export type UploadedVideo = TPublicApiCompleteAssetUploadResponse & {
  fileName: string;
  mimeType: VideoMimeType;
  byteSize: number;
};

const DEFAULT_FILE_NAME = 'video.mp4';
const MAX_SPOOLED_BYTES = 1024 * 1024 * 1024;

export const videoFileHelpText =
  'An MP4, MOV, AVI or MKV file, or a link to one. Zapier gives each step 30 seconds, so a long recording may time out before it finishes uploading. Use Video URL for those.';

function throwWhenThrottled(z: ZObject, response: HttpResponse | RawHttpResponse): void {
  if (response.status === 429) throwApiErrors(response as HttpResponse, z);
}

async function downloadVideo(z: ZObject, fileUrl: string): Promise<RawHttpResponse> {
  const options = {
    url: fileUrl,
    method: 'GET' as const,
    raw: true as const,
    headers: { 'Accept-Encoding': 'identity' },
    skipThrowForStatus: true
  };
  const download = await z.request(options);
  throwWhenThrottled(z, download);

  if (download.status >= 400) {
    throw new z.errors.Error(
      `The video file could not be downloaded (HTTP ${download.status}).`,
      'FileDownloadFailed',
      download.status
    );
  }

  return download;
}

type SpooledDownload = {
  bodyPath: string;
  directory: string;
  byteSize: number;
};

async function spoolDownload(download: RawHttpResponse): Promise<SpooledDownload> {
  const directory = await mkdtemp(join(tmpdir(), 'classroomio-video-'));
  const bodyPath = join(directory, 'source');
  let byteSize = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      byteSize += chunk.length;

      if (byteSize > MAX_SPOOLED_BYTES) {
        callback(new Error('The video is larger than the maximum of 1024MB.'));

        return;
      }

      callback(null, chunk);
    }
  });

  try {
    await pipeline(download.body, counter, createWriteStream(bodyPath));
  } catch (error) {
    await rm(directory, { recursive: true, force: true });

    throw error;
  }

  return { bodyPath, directory, byteSize };
}

function removeSpooledDownload(spooled: SpooledDownload | undefined): Promise<void> {
  if (!spooled) return Promise.resolve();

  return rm(spooled.directory, { recursive: true, force: true });
}

/**
 * The body to upload and how many bytes it has. The declared length is trusted only for an unencoded download: a
 * compressed one arrives decoded, so its Content-Length counts other bytes. An unknown length is spooled to a
 * temporary file, bounded to the maximum video size, instead of being held in memory.
 */
async function readUploadBody(download: RawHttpResponse) {
  const encoding = download.getHeader('content-encoding')?.toLowerCase() ?? 'identity';
  const declaredLength = Number(download.getHeader('content-length'));

  if (encoding === 'identity' && Number.isFinite(declaredLength) && declaredLength > 0) {
    return { body: download.body, byteSize: declaredLength, spooled: undefined };
  }

  const spooled = await spoolDownload(download);
  const body = createReadStream(spooled.bodyPath);

  return { body, byteSize: spooled.byteSize, spooled };
}

function destroyBody(body: unknown): void {
  if (!body || typeof body !== 'object' || !('destroy' in body)) return;

  const destroy = body.destroy;

  if (typeof destroy === 'function') destroy.call(body);
}

/**
 * Downloads a video from a Zapier file field, uploads it to the organization's media library and starts its
 * processing (thumbnails, encoding, transcription), whether or not a lesson uses it.
 * Throws when the file is missing, empty, not a supported video type, or the upload fails.
 */
export async function uploadVideoFromFile(z: ZObject, fileUrl: string, fileNameInput?: string): Promise<UploadedVideo> {
  const download = await downloadVideo(z, fileUrl);
  let bodyToUpload: Awaited<ReturnType<typeof readUploadBody>>['body'] | undefined;
  let spooled: SpooledDownload | undefined;

  try {
    const sourceFileName =
      readContentDispositionFileName(download.getHeader('content-disposition')) || readUrlFileName(fileUrl);
    const fileName = fileNameInput?.trim() || sourceFileName || DEFAULT_FILE_NAME;
    const mimeType = resolveVideoFileType(download.getHeader('content-type'), sourceFileName, fileName);

    if (!mimeType) {
      throw new z.errors.Error(
        `${fileName} is not a supported video. Use an MP4, MOV, AVI or MKV file.`,
        'UnsupportedVideoType',
        400
      );
    }

    const readBody = await readUploadBody(download);
    bodyToUpload = readBody.body;
    spooled = readBody.spooled;
    const byteSize = readBody.byteSize;
    const body = bodyToUpload;
    if (byteSize === 0) {
      throw new z.errors.Error(`${fileName} is empty.`, 'EmptyVideoFile', 400);
    }

    const reservationRoute = apiRoute('reserveVideoUpload');
    const reservationBody = { kind: 'video', fileName, mimeType, byteSize };
    const reservation = await z.request({ ...reservationRoute, body: reservationBody });
    const { assetId, uploadUrl } = reservation.data.data as TPublicApiAssetUploadResponse;
    const contentLength = String(byteSize);
    const uploadHeaders = { 'Content-Type': mimeType, 'Content-Length': contentLength };
    const uploadOptions = {
      url: uploadUrl,
      method: 'PUT' as const,
      body,
      headers: uploadHeaders,
      skipThrowForStatus: true
    };
    const upload = await z.request(uploadOptions);
    throwWhenThrottled(z, upload);

    if (upload.status >= 400) {
      throw new z.errors.Error(
        `ClassroomIO storage rejected the video upload (HTTP ${upload.status}).`,
        'VideoUploadFailed',
        upload.status
      );
    }

    const completionRoute = apiRoute('completeVideoUpload', { assetId });
    let completion;

    try {
      completion = await z.request(completionRoute);
    } catch (error) {
      const reason = readErrorReason(error);

      throw new z.errors.HaltedError(
        `The video was uploaded as assetId ${assetId}, but its processing could not be started: ${reason} Do not upload it again; to retry, call POST /public-api/v1/assets/${assetId}/complete.`
      );
    }

    const { status, hlsStatus } = completion.data.data as TPublicApiCompleteAssetUploadResponse;

    return { assetId, status, hlsStatus, fileName, mimeType, byteSize };
  } finally {
    destroyBody(bodyToUpload);
    destroyBody(download.body);
    await removeSpooledDownload(spooled);
  }
}
