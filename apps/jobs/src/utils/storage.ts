import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NotFound,
  PutObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

import { getS3Client, getStorageConfig } from '../config/storage';

const SOURCE_URL_TTL_SECONDS = 15 * 60;

/**
 * Streams an S3 object to a temp file on disk and returns the absolute path.
 * Workers prefer disk over buffers so ffmpeg can seek without holding the
 * whole video in RAM.
 */
export async function objectExists(bucket: string, key: string): Promise<boolean> {
  try {
    await getS3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (error) {
    if (error instanceof NotFound || (error as { name?: string }).name === 'NotFound') {
      return false;
    }

    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) {
      return false;
    }

    throw error;
  }
}

export async function downloadObjectToTempFile(bucket: string, key: string, fileNameHint?: string): Promise<string> {
  const dir = path.join(tmpdir(), 'cio-jobs');
  await mkdir(dir, { recursive: true });

  const safeName = fileNameHint?.replace(/[^a-zA-Z0-9._-]/g, '_') ?? 'media';
  const localPath = path.join(dir, `${Date.now()}_${process.pid}_${randomUUID()}_${safeName}`);

  const response = await getS3Client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!response.Body) {
    throw new Error(`S3 object ${bucket}/${key} returned no body`);
  }

  const body = response.Body as Readable;
  try {
    await pipeline(body, createWriteStream(localPath));
  } catch (error) {
    await safeUnlink(localPath);
    throw error;
  }

  return localPath;
}

/**
 * A GET URL for an object, signed for the worker's own storage endpoint and valid for 15 minutes. ffmpeg reads
 * it with range requests, so it fetches only the bytes it decodes.
 */
export async function presignObjectUrl(bucket: string, key: string): Promise<string> {
  const command = new GetObjectCommand({ Bucket: bucket, Key: key });

  return getSignedUrl(getS3Client(), command, { expiresIn: SOURCE_URL_TTL_SECONDS });
}

/** An object's size in bytes, read from its metadata without fetching the body. */
export async function getObjectSize(bucket: string, key: string): Promise<number> {
  const head = await getS3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));

  return head.ContentLength ?? 0;
}

/** The whole body of a small text object, such as an HLS playlist. */
export async function readObjectText(bucket: string, key: string): Promise<string> {
  const response = await getS3Client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!response.Body) {
    throw new Error(`S3 object ${bucket}/${key} returned no body`);
  }

  return response.Body.transformToString('utf-8');
}

export async function uploadFileToBucket(
  bucket: string,
  key: string,
  localPath: string,
  contentType: string,
  cacheControl?: string
): Promise<void> {
  const buffer = await readFile(localPath);
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: cacheControl
    })
  );
}

export async function uploadBufferToBucket(
  bucket: string,
  key: string,
  buffer: Buffer,
  contentType: string,
  cacheControl?: string
): Promise<void> {
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: cacheControl
    })
  );
}

/**
 * Streams a local file to object storage without reading it into memory,
 * so large extracted package files keep worker memory flat.
 */
export async function uploadStreamToBucket(
  bucket: string,
  key: string,
  localPath: string,
  contentType: string,
  cacheControl?: string
): Promise<void> {
  const { createReadStream } = await import('node:fs');

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: createReadStream(localPath),
      ContentType: contentType,
      CacheControl: cacheControl
    })
  );
}

export async function deleteObjectFromBucket(bucket: string, key: string): Promise<void> {
  await getS3Client().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

/**
 * Deletes a package version's extracted files and its generated index.
 * Throws when any listing or deletion fails, including per-object errors
 * that a batch delete reports with a successful response.
 */
export async function deletePackageStoragePrefix(bucket: string, contentPrefix: string): Promise<void> {
  if (!contentPrefix) return;

  let continuationToken: string | undefined;
  do {
    const page = await getS3Client().send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: `${contentPrefix}/`,
        ContinuationToken: continuationToken
      })
    );
    const keys = (page.Contents ?? []).map((entry) => entry.Key).filter((key): key is string => Boolean(key));

    if (keys.length > 0) {
      const result = await getS3Client().send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true }
        })
      );
      const failures = result.Errors ?? [];

      if (failures.length > 0) {
        const [first] = failures;
        throw new Error(
          `Failed to delete ${failures.length} object(s) under ${contentPrefix}/: ${first.Key} ${first.Code ?? ''} ${first.Message ?? ''}`.trim()
        );
      }
    }

    if (page.IsTruncated && !page.NextContinuationToken) {
      throw new Error(`Listing under ${contentPrefix}/ was truncated without a continuation token`);
    }

    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  await getS3Client().send(new DeleteObjectCommand({ Bucket: bucket, Key: `${contentPrefix}.index.json` }));
}

export async function safeUnlink(filePath: string | undefined | null): Promise<void> {
  if (!filePath) return;

  try {
    await unlink(filePath);
  } catch {
    // best-effort cleanup
  }
}

export function videosBucket(): string {
  return getStorageConfig().bucketVideos;
}

export function mediaBucket(): string {
  return getStorageConfig().bucketMedia;
}

export function scormBucket(): string {
  return getStorageConfig().bucketScorm;
}
