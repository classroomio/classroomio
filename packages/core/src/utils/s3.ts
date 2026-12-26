import { Readable } from 'node:stream';

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectCommandInput,
  GetObjectCommand,
  GetObjectCommandInput,
  HeadObjectCommand,
  ListMultipartUploadsCommand,
  PutObjectCommand,
  PutObjectCommandInput,
  UploadPartCommand,
  type CompletedPart
} from '@aws-sdk/client-s3';

import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getPresignS3Client, getS3Client, getStorageConfig } from '../config/storage';
import { logRedisUnavailableOnce, redis } from './redis/redis';

export type GetSignedUrlParameters = Parameters<typeof getSignedUrl>;

const PRESIGN_CACHE_TTL_SECONDS = 3000; // 50 min; presigned URLs typically valid 1 hour
const PRESIGN_CACHE_KEY_PREFIX = 'presign:download:';

export async function uploadToS3(params: PutObjectCommandInput): Promise<{ success: boolean; error?: string }> {
  try {
    await getS3Client().send(new PutObjectCommand(params));
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function getFromS3(
  params: GetObjectCommandInput
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const data = await getS3Client().send(new GetObjectCommand(params));
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function deleteFromS3(
  params: DeleteObjectCommandInput,
  signal?: AbortSignal
): Promise<{ success: boolean; error?: string }> {
  try {
    await getS3Client().send(new DeleteObjectCommand(params), { abortSignal: signal });
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Generates presigned URLs for download for a list of keys in a specific bucket.
 * Uses Redis cache to avoid repeated S3 getSignedUrl calls for the same file.
 * @param keys Array of S3 keys
 * @param bucketName Bucket name (e.g., 'videos', 'documents')
 * @returns Record mapping keys to presigned URLs
 */
export async function generateDownloadPresignedUrls(
  keys: string[],
  bucketName: string
): Promise<Record<string, string>> {
  const signedUrls: Record<string, string> = {};
  const config = getStorageConfig();
  const client = getPresignS3Client();

  if (keys.length === 0) {
    return signedUrls;
  }

  const cacheKeys = keys.map((key) => `${PRESIGN_CACHE_KEY_PREFIX}${bucketName}:${key}`);

  let cachedValues: (string | null)[] | null = null;
  try {
    cachedValues = await redis.mGet(cacheKeys);
  } catch (error) {
    logRedisUnavailableOnce('Redis cache unavailable for presigned URLs, falling back to S3', error);
  }

  const keysToGenerate: string[] = [];
  if (cachedValues) {
    cachedValues.forEach((val, i) => {
      if (val) {
        signedUrls[keys[i]] = val;
      } else {
        keysToGenerate.push(keys[i]);
      }
    });
  } else {
    keysToGenerate.push(...keys);
  }

  if (keysToGenerate.length === 0) {
    return signedUrls;
  }

  const urlPromises = keysToGenerate.map(async (key) => {
    try {
      const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: key
      }) as GetSignedUrlParameters[1];

      const presignedUrl = await getSignedUrl(client as GetSignedUrlParameters[0], command, {
        expiresIn: config.presignDownloadExpiresSeconds
      });

      return { key, presignedUrl };
    } catch (error) {
      console.error(`Failed to generate presigned URL for key "${key}" in bucket "${bucketName}":`, error);
      return null;
    }
  });

  const results = await Promise.all(urlPromises);

  try {
    const pipeline = redis.multi();
    results.forEach((result) => {
      if (result) {
        signedUrls[result.key] = result.presignedUrl;
        const cacheKey = `${PRESIGN_CACHE_KEY_PREFIX}${bucketName}:${result.key}`;
        pipeline.setEx(cacheKey, PRESIGN_CACHE_TTL_SECONDS, result.presignedUrl);
      }
    });
    await pipeline.exec();
  } catch (error) {
    logRedisUnavailableOnce('Redis cache write unavailable for presigned URLs, continuing without cache', error);
    // URLs are already in signedUrls; cache write failure is non-fatal
  }

  return signedUrls;
}

/**
 * Generates a presigned URL for upload
 * @param fileKey S3 key for the file
 * @param bucketName Bucket name (e.g., 'videos', 'documents')
 * @param contentType MIME type of the file
 * @returns Presigned URL for upload
 */
/**
 * Whether a HeadObject rejection means the object is absent, as opposed to a
 * credential, network or throttling failure. Treating those as absent would tell
 * a caller its completed upload never landed.
 */
function isObjectNotFoundError(error: unknown): boolean {
  const candidate = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };

  return (
    candidate?.name === 'NotFound' || candidate?.Code === 'NoSuchKey' || candidate?.$metadata?.httpStatusCode === 404
  );
}

/**
 * Whether an object exists, used to confirm a presigned upload actually landed
 * before an asset is treated as uploaded. Returns its size so a zero-byte PUT
 * is not mistaken for a successful upload.
 */
export async function headVideoObject(key: string): Promise<{ exists: boolean; byteSize: number }> {
  const config = getStorageConfig();
  const client = getS3Client();

  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: config.bucketVideos, Key: key }));

    return { exists: true, byteSize: head.ContentLength ?? 0 };
  } catch (error) {
    if (isObjectNotFoundError(error)) {
      return { exists: false, byteSize: 0 };
    }

    console.error('headVideoObject error:', error);
    throw error;
  }
}

/**
 * Whether a document upload landed, with its size, so a document asset is only used once its file exists.
 */
export async function headDocumentObject(key: string): Promise<{ exists: boolean; byteSize: number }> {
  const config = getStorageConfig();
  const client = getS3Client();

  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: config.bucketDocuments, Key: key }));

    return { exists: true, byteSize: head.ContentLength ?? 0 };
  } catch (error) {
    if (isObjectNotFoundError(error)) {
      return { exists: false, byteSize: 0 };
    }

    console.error('headDocumentObject error:', error);
    throw error;
  }
}

export async function generateUploadPresignedUrl(
  fileKey: string,
  bucketName: string,
  contentType: string,
  contentLength?: number
): Promise<string> {
  const config = getStorageConfig();
  const client = getPresignS3Client();

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
    ContentType: contentType,
    ...(contentLength === undefined ? {} : { ContentLength: contentLength })
  }) as GetSignedUrlParameters[1];

  const presignedUrl = await getSignedUrl(client as GetSignedUrlParameters[0], command, {
    expiresIn: config.presignUploadExpiresSeconds,
    // Signing content-length binds the declared size into the signature, so the
    // URL cannot be used to upload a different number of bytes than was checked.
    ...(contentLength === undefined ? {} : { signableHeaders: new Set(['content-length']) })
  });

  return presignedUrl;
}

/**
 * Presigned PUT for an object in the public media bucket. The URL only accepts this exact content type and size.
 */
export async function generateMediaUploadPresignedUrl(
  fileKey: string,
  contentType: string,
  contentLength: number
): Promise<string> {
  return signTypedUpload(getStorageConfig().bucketMedia, fileKey, contentType, contentLength);
}

/**
 * Presigned PUT for a document, with content-type and content-length signed so the stored object cannot be served
 * as a different type than the one checked, such as HTML under a PDF key.
 */
export async function generateTypedDocumentUploadPresignedUrl(
  fileKey: string,
  contentType: string,
  contentLength: number
): Promise<string> {
  return signTypedUpload(getStorageConfig().bucketDocuments, fileKey, contentType, contentLength);
}

async function signTypedUpload(
  bucketName: string,
  fileKey: string,
  contentType: string,
  contentLength: number
): Promise<string> {
  const config = getStorageConfig();
  const client = getPresignS3Client();

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
    ContentType: contentType,
    ContentLength: contentLength
  }) as GetSignedUrlParameters[1];

  return getSignedUrl(client as GetSignedUrlParameters[0], command, {
    expiresIn: config.presignUploadExpiresSeconds,
    // The S3 presigner leaves content-type unsigned by default, which would let a caller store HTML or SVG under an image key.
    signableHeaders: new Set(['content-type', 'content-length'])
  });
}

/** 6h presigned GET for private transcript VTT objects (not Redis-cached). */
export const TRANSCRIPT_VTT_PRESIGN_SECONDS = 21_600;

export async function generateTranscriptVttPresignedUrl(key: string, bucketName: string): Promise<string> {
  const client = getPresignS3Client();

  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: key
  }) as GetSignedUrlParameters[1];

  return getSignedUrl(client as GetSignedUrlParameters[0], command, {
    expiresIn: TRANSCRIPT_VTT_PRESIGN_SECONDS
  });
}

/**
 * Generates presigned URLs for video download
 * @param keys Array of video keys
 * @returns Record mapping keys to presigned URLs
 */
export async function generateVideoDownloadPresignedUrls(keys: string[]): Promise<Record<string, string>> {
  const config = getStorageConfig();
  return generateDownloadPresignedUrls(keys, config.bucketVideos);
}

/**
 * Generates presigned URLs for document download
 * @param keys Array of document keys
 * @returns Record mapping keys to presigned URLs
 */
export async function generateDocumentDownloadPresignedUrls(keys: string[]): Promise<Record<string, string>> {
  const config = getStorageConfig();
  return generateDownloadPresignedUrls(keys, config.bucketDocuments);
}

/**
 * Generates a presigned URL for video upload
 * @param fileKey S3 key for the video file
 * @param contentType MIME type of the video file
 * @returns Presigned URL for upload
 */
export async function generateVideoUploadPresignedUrl(
  fileKey: string,
  contentType: string,
  contentLength?: number
): Promise<string> {
  const config = getStorageConfig();
  return generateUploadPresignedUrl(fileKey, config.bucketVideos, contentType, contentLength);
}

/** S3 parts must be at least 5 MiB except the last; 16 MiB keeps memory per upload small. */
export const MULTIPART_PART_BYTES = 16 * 1024 * 1024;

/**
 * How long a cleanup request may take before it is abandoned, so a storage service that stops answering cannot hold a
 * worker or request.
 */
const STORAGE_CLEANUP_TIMEOUT_MS = 15_000;

type TErrorAwareBody = AsyncIterable<Buffer> & {
  on?: (event: 'error', listener: (error: unknown) => void) => unknown;
  removeListener?: (event: 'error', listener: (error: unknown) => void) => unknown;
  destroy?: () => void;
};

/** A signal that abandons one cleanup request after {@link STORAGE_CLEANUP_TIMEOUT_MS}; the storage client itself never times out. */
export function cleanupAbortSignal(): AbortSignal {
  return AbortSignal.timeout(STORAGE_CLEANUP_TIMEOUT_MS);
}

/**
 * Streams a body of unknown length into the videos bucket as a multipart upload, holding at most one
 * part in memory. Every part but the last is exactly {@link MULTIPART_PART_BYTES}, which R2 requires.
 * Tries to abort the multipart upload when the body or a part fails, and logs an abort that fails. `signal` stops
 * a request to storage that never answers. Cleanup requests use their own bounded signal.
 * Returns the number of bytes written.
 */
export async function uploadStreamToVideoBucket(
  key: string,
  body: AsyncIterable<Buffer>,
  contentType: string,
  signal?: AbortSignal
): Promise<number> {
  const config = getStorageConfig();
  const client = getS3Client();
  const bucket = config.bucketVideos;
  const errorAwareBody = body as TErrorAwareBody;
  let bodyError: unknown;
  let hasBodyError = false;
  const recordBodyError = (error: unknown) => {
    if (!hasBodyError) {
      hasBodyError = true;
      bodyError = error;
    }
  };
  const releaseBody = () => {
    if (typeof errorAwareBody.destroy === 'function') {
      errorAwareBody.destroy();
    }
  };
  const detachBodyListener = () => {
    if (typeof errorAwareBody.removeListener === 'function') {
      errorAwareBody.removeListener('error', recordBodyError);
    }
  };

  if (typeof errorAwareBody.on === 'function') {
    errorAwareBody.on('error', recordBodyError);
  }

  let created: { UploadId?: string };

  try {
    created = await client.send(
      new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
      { abortSignal: signal }
    );
  } catch (error) {
    releaseBody();
    detachBodyListener();
    throw hasBodyError ? bodyError : error;
  }

  const uploadId = created.UploadId;

  if (!uploadId) {
    releaseBody();
    detachBodyListener();
    throw hasBodyError ? bodyError : new Error(`Storage did not start a multipart upload for ${key}`);
  }

  const parts: CompletedPart[] = [];
  let pending: Buffer[] = [];
  let pendingBytes = 0;
  let totalBytes = 0;

  const uploadPart = async (partBody: Buffer) => {
    const partNumber = parts.length + 1;
    const uploaded = await client.send(
      new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber, Body: partBody }),
      { abortSignal: signal }
    );
    parts.push({ ETag: uploaded.ETag, PartNumber: partNumber });
  };

  try {
    if (hasBodyError) throw bodyError;

    for await (const chunk of body) {
      pending.push(chunk);
      pendingBytes += chunk.length;
      totalBytes += chunk.length;

      while (pendingBytes >= MULTIPART_PART_BYTES) {
        const buffered = Buffer.concat(pending, pendingBytes);
        pending = [buffered.subarray(MULTIPART_PART_BYTES)];
        pendingBytes = buffered.length - MULTIPART_PART_BYTES;
        await uploadPart(buffered.subarray(0, MULTIPART_PART_BYTES));
      }
    }

    if (pendingBytes > 0 || parts.length === 0) {
      await uploadPart(Buffer.concat(pending, pendingBytes));
    }

    await client.send(
      new CompleteMultipartUploadCommand({
        Bucket: bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: { Parts: parts }
      }),
      { abortSignal: signal }
    );

    return totalBytes;
  } catch (error) {
    const abortSignal = cleanupAbortSignal();
    await client
      .send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }), { abortSignal })
      .catch((abortError) => console.error('uploadStreamToVideoBucket abort error:', { key, error: abortError }));

    throw error;
  } finally {
    detachBodyListener();
  }
}

/**
 * Aborts multipart uploads to the videos bucket that were started under `keyPrefix` and never finished,
 * such as by a worker stopped mid upload. Storage keeps, and bills for, their parts until they are aborted.
 */
export async function abortUnfinishedVideoUploads(keyPrefix: string): Promise<void> {
  const { bucketVideos: bucket } = getStorageConfig();
  const client = getS3Client();
  let keyMarker: string | undefined;
  let uploadIdMarker: string | undefined;
  let hasMore = true;

  while (hasMore) {
    const listAbortSignal = cleanupAbortSignal();
    const page = await client.send(
      new ListMultipartUploadsCommand({
        Bucket: bucket,
        Prefix: keyPrefix,
        KeyMarker: keyMarker,
        UploadIdMarker: uploadIdMarker
      }),
      { abortSignal: listAbortSignal }
    );

    for (const { Key, UploadId } of page.Uploads ?? []) {
      const abortSignal = cleanupAbortSignal();
      await client.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key, UploadId }), { abortSignal });
    }

    keyMarker = page.NextKeyMarker;
    uploadIdMarker = page.NextUploadIdMarker;
    hasMore = page.IsTruncated === true && keyMarker !== undefined;
  }
}

/** Remove a video object no asset uses, such as an oversized upload or a file an import left. Throws when storage does not confirm the delete. */
export async function deleteVideoObject(key: string): Promise<void> {
  const config = getStorageConfig();
  const result = await deleteFromS3({ Bucket: config.bucketVideos, Key: key }, cleanupAbortSignal());

  if (!result.success) {
    throw new Error(result.error ?? `Failed to delete video object ${key}`);
  }
}

/**
 * Generates a presigned URL for document upload
 * @param fileKey S3 key for the document file
 * @param contentType MIME type of the document file
 * @returns Presigned URL for upload
 */
export async function generateDocumentUploadPresignedUrl(
  fileKey: string,
  contentType: string,
  contentLength?: number
): Promise<string> {
  const config = getStorageConfig();
  return generateUploadPresignedUrl(fileKey, config.bucketDocuments, contentType, contentLength);
}

export const SCORM_UPLOAD_CONTENT_TYPE = 'application/zip';

/**
 * Generates a presigned PUT URL for a SCORM package ZIP in the private scorm bucket.
 */
export async function generateScormUploadPresignedUrl(fileKey: string, contentLength?: number): Promise<string> {
  const config = getStorageConfig();
  return generateUploadPresignedUrl(fileKey, config.bucketScorm, SCORM_UPLOAD_CONTENT_TYPE, contentLength);
}

/**
 * Returns the byte size of an object, or null when it does not exist.
 */
export async function headS3ObjectSize(bucket: string, key: string): Promise<number | null> {
  return (await headS3Object(bucket, key))?.size ?? null;
}

/**
 * Returns the stored size and content type of an object, or null when it does not exist.
 */
export async function headS3Object(
  bucket: string,
  key: string
): Promise<{ size: number; contentType: string | null } | null> {
  try {
    const output = await getS3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    if (typeof output.ContentLength !== 'number') return null;

    return { size: output.ContentLength, contentType: output.ContentType ?? null };
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    const name = (error as { name?: string }).name;
    if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') return null;

    throw error;
  }
}

/**
 * Streams an object, optionally a byte range, for workers that process uploads without buffering them.
 */
export async function getS3ObjectStream(bucket: string, key: string, range?: string): Promise<ReadableStream> {
  const output = await getS3Client().send(
    new GetObjectCommand({ Bucket: bucket, Key: key, ...(range ? { Range: range } : {}) })
  );
  if (!output.Body) throw new Error(`S3 object ${bucket}/${key} returned no body`);
  if (output.Body instanceof Readable) {
    return Readable.toWeb(output.Body) as ReadableStream;
  }

  return output.Body as ReadableStream;
}
