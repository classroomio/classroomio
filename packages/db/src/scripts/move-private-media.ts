import { CopyObjectCommand, DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { sql } from 'drizzle-orm';

import { db } from '../drizzle';
import { resolveStorageEndpoint } from '../utils/seed/scorm-content';

const PREFIXES = ['audio/', 'transcripts/'];
const dryRun = process.argv.includes('--dry-run');

const storage = resolveStorageEndpoint();
if (!storage) {
  console.error('Object storage is not configured. Set the OBJECT_STORAGE_* or CLOUDFLARE_* variables.');
  process.exit(1);
}

const customBuckets = Boolean(
  process.env.OBJECT_STORAGE_ENDPOINT &&
    process.env.OBJECT_STORAGE_ACCESS_KEY_ID &&
    process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY
);
const mediaBucket = (customBuckets && process.env.OBJECT_STORAGE_BUCKET_MEDIA) || 'media';
const videosBucket = (customBuckets && process.env.OBJECT_STORAGE_BUCKET_VIDEOS) || 'videos';

const client = new S3Client({
  region: storage.region,
  endpoint: storage.endpoint,
  credentials: { accessKeyId: storage.accessKeyId, secretAccessKey: storage.secretAccessKey },
  forcePathStyle: storage.forcePathStyle
});

async function listKeys(prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const listed = await client.send(
      new ListObjectsV2Command({ Bucket: mediaBucket, Prefix: prefix, ContinuationToken: continuationToken })
    );
    for (const entry of listed.Contents ?? []) {
      if (entry.Key) keys.push(entry.Key);
    }
    continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (continuationToken);

  return keys;
}

async function deleteKeys(keys: string[]) {
  for (let index = 0; index < keys.length; index += 1000) {
    const batch = keys.slice(index, index + 1000);
    const objects = batch.map((Key) => ({ Key }));
    const result = await client.send(
      new DeleteObjectsCommand({
        Bucket: mediaBucket,
        Delete: { Objects: objects, Quiet: true }
      })
    );
    if (result.Errors?.length) {
      throw new Error(
        `Could not delete ${result.Errors.length} files from ${mediaBucket}, e.g. ${result.Errors[0]?.Key}`
      );
    }
  }
}

async function movePrivateMedia() {
  try {
    const keys = (await Promise.all(PREFIXES.map(listKeys))).flat();
    console.log(`${keys.length} audio and transcript files in "${mediaBucket}" to move to "${videosBucket}".`);

    if (dryRun) {
      process.exit(0);
    }

    for (const key of keys) {
      const encodedKey = key.split('/').map(encodeURIComponent).join('/');
      await client.send(
        new CopyObjectCommand({
          Bucket: videosBucket,
          Key: key,
          CopySource: `${mediaBucket}/${encodedKey}`
        })
      );
    }

    const transcripts = await db.execute(
      sql`UPDATE media_transcript SET vtt_bucket = ${videosBucket} WHERE vtt_bucket = ${mediaBucket}`
    );
    const audioSteps = await db.execute(
      sql`UPDATE job_step SET result = jsonb_set(result, '{bucket}', to_jsonb(${videosBucket}::text))
          WHERE step_key = 'extract-audio' AND result->>'bucket' = ${mediaBucket}`
    );

    await deleteKeys(keys);

    const count = (result: unknown) => (result as { count?: number }).count ?? 0;
    console.log(
      `Moved ${keys.length} files; updated ${count(transcripts)} transcript rows and ${count(audioSteps)} audio job steps.`
    );
    process.exit(0);
  } catch (error) {
    console.error('movePrivateMedia failed:', error);
    process.exit(1);
  }
}

movePrivateMedia();
