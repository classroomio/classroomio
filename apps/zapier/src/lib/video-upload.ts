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
import { throwApiErrors } from './http';

type VideoMimeType = TPublicApiCreateAsset['mimeType'];

export type UploadedVideo = TPublicApiCompleteAssetUploadResponse & {
  fileName: string;
  mimeType: VideoMimeType;
  byteSize: number;
};

const DEFAULT_FILE_NAME = 'video.mp4';

export const videoFileHelpText =
  'An MP4, MOV, AVI or MKV file, or a link to one. Zapier gives each step 30 seconds, so a long recording may time out before it finishes uploading. Use Video URL for those.';

function throwWhenThrottled(z: ZObject, response: HttpResponse | RawHttpResponse): void {
  if (response.status === 429) throwApiErrors(response as HttpResponse, z);
}

async function downloadVideo(z: ZObject, fileUrl: string): Promise<RawHttpResponse> {
  const download = await z.request({
    url: fileUrl,
    method: 'GET',
    raw: true,
    headers: { 'Accept-Encoding': 'identity' },
    skipThrowForStatus: true
  });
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

/**
 * The bytes to upload and how many there are. The declared length is trusted only for an unencoded download: a
 * compressed one arrives decoded, so its Content-Length counts other bytes.
 */
async function readUploadBody(download: RawHttpResponse) {
  const encoding = download.getHeader('content-encoding')?.toLowerCase() ?? 'identity';
  const declaredLength = Number(download.getHeader('content-length'));

  if (encoding === 'identity' && Number.isFinite(declaredLength) && declaredLength > 0) {
    return { body: download.body, byteSize: declaredLength };
  }

  const buffer = await download.buffer();

  return { body: buffer, byteSize: buffer.length };
}

/**
 * Downloads a video from a Zapier file field, uploads it to the organization's media library and starts its
 * processing (thumbnails, encoding, transcription), whether or not a lesson uses it.
 * Throws when the file is missing, empty, not a supported video type, or the upload fails.
 */
export async function uploadVideoFromFile(z: ZObject, fileUrl: string, fileNameInput?: string): Promise<UploadedVideo> {
  const download = await downloadVideo(z, fileUrl);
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

  const { body, byteSize } = await readUploadBody(download);

  if (byteSize === 0) {
    throw new z.errors.Error(`${fileName} is empty.`, 'EmptyVideoFile', 400);
  }

  const reservation = await z.request({
    ...apiRoute('reserveVideoUpload'),
    body: { kind: 'video', fileName, mimeType, byteSize }
  });
  const { assetId, uploadUrl } = reservation.data.data as TPublicApiAssetUploadResponse;

  const upload = await z.request({
    url: uploadUrl,
    method: 'PUT',
    body,
    headers: { 'Content-Type': mimeType, 'Content-Length': String(byteSize) },
    skipThrowForStatus: true
  });
  throwWhenThrottled(z, upload);

  if (upload.status >= 400) {
    throw new z.errors.Error(
      `ClassroomIO storage rejected the video upload (HTTP ${upload.status}).`,
      'VideoUploadFailed',
      upload.status
    );
  }

  const completion = await z.request(apiRoute('completeVideoUpload', { assetId }));
  const { status, hlsStatus } = completion.data.data as TPublicApiCompleteAssetUploadResponse;

  return { assetId, status, hlsStatus, fileName, mimeType, byteSize };
}
