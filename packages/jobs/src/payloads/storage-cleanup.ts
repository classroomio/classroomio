import * as z from 'zod';

const ZBucketKey = z.object({ bucket: z.string().min(1), key: z.string().min(1) });
const ZBucketPrefix = z.object({ bucket: z.string().min(1), prefix: z.string().min(1) });

/**
 * Remove objects no asset needs any more: everything backing a deleted asset, or files a video import left
 * that could not be deleted at the time. The database may no longer record where they are by the time this runs,
 * so the producer passes the concrete keys and prefixes. Deletion is idempotent — missing objects are fine.
 */
export const ZAssetStorageCleanupPayload = z.object({
  assetId: z.string().min(1),
  organizationId: z.string().min(1),
  /** Whole object trees to sweep (e.g. HLS `{assetId}/`, `thumbnails/{assetId}/`). */
  prefixes: z.array(ZBucketPrefix).default([]),
  /** Individual objects (e.g. raw upload, transcript VTT). */
  keys: z.array(ZBucketKey).default([]),
  /** Key prefixes in the videos bucket whose unfinished multipart uploads are aborted. */
  unfinishedVideoUploadPrefixes: z.array(z.string().min(1)).optional()
});
export type TAssetStorageCleanupPayload = z.infer<typeof ZAssetStorageCleanupPayload>;
