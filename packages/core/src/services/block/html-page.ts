import { randomUUID } from 'node:crypto';

import { db } from '@cio/db/drizzle';
import {
  createAsset,
  deleteAsset,
  getAssetById,
  listAssetUsagesByAsset,
  lockAssetForDelete,
  updateAsset
} from '@cio/db/queries/assets';
import { listLessonBlockRows } from '@cio/db/queries/block';
import { lockAccountRoot } from '@cio/db/queries/limits';
import type { TAsset } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { HTML_BLOCK_NAME_MAX_LENGTH, HTML_PAGE_MAX_BYTES, type THtmlPage } from '@cio/utils/validation/block';

import { getStorageConfig } from '../../config/storage';
import { deleteFromS3, getFromS3, uploadToS3 } from '../../utils/s3';
import { assertStorageCapacityOrThrow } from '../assets/storage-limit';

const HTML_PAGE_SOURCE = 'html_block';
const HTML_PAGE_MIME_TYPE = 'text/html';
const HTML_PAGE_ASSET_KIND = 'html';
const LEGACY_HTML_PAGE_ASSET_KIND = 'document';

function isHtmlPageAsset(asset: TAsset): boolean {
  const metadata = (asset.metadata ?? {}) as Record<string, unknown>;

  return (
    (asset.kind === HTML_PAGE_ASSET_KIND || asset.kind === LEGACY_HTML_PAGE_ASSET_KIND) &&
    asset.mimeType === HTML_PAGE_MIME_TYPE &&
    metadata.source === HTML_PAGE_SOURCE &&
    asset.status === 'active'
  );
}

/**
 * A file name for a page: its <title> as a slug, or `fallback` when it has none.
 */
export function deriveHtmlPageName(html: string, fallback: string): string {
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '';
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const name = slug ? `${slug}.html` : fallback;

  return name.slice(0, HTML_BLOCK_NAME_MAX_LENGTH);
}

export interface HtmlPageInput {
  organizationId: string;
  profileId: string;
  name: string;
  html: string;
}

/**
 * Stores an HTML page in the documents bucket and records it as an organization asset. Removes the stored file when
 * the asset record cannot be created. Throws HTML_TOO_LARGE past {@link HTML_PAGE_MAX_BYTES}, and
 * STORAGE_LIMIT_REACHED when the page would take the account past its storage limit.
 */
export async function createHtmlPage({ organizationId, profileId, name, html }: HtmlPageInput): Promise<THtmlPage> {
  const body = Buffer.from(html, 'utf8');
  if (body.byteLength > HTML_PAGE_MAX_BYTES) {
    throw new AppError('The HTML page is too large', ErrorCodes.HTML_TOO_LARGE, 413);
  }

  const config = getStorageConfig();
  const storageKey = `${organizationId}/html-pages/${randomUUID()}.html`;
  // Stored as plain text so a raw storage URL never renders the page; only the sandboxed content route serves it as HTML.
  const upload = await uploadToS3({
    Bucket: config.bucketDocuments,
    Key: storageKey,
    Body: body,
    ContentType: 'text/plain; charset=utf-8'
  });
  if (!upload.success) {
    throw new AppError('Failed to store the HTML page', ErrorCodes.INTERNAL_ERROR, 502);
  }

  let asset: TAsset;
  try {
    asset = await db.transaction(async (tx) => {
      await lockAccountRoot(organizationId, tx);
      await assertStorageCapacityOrThrow(organizationId, body.byteLength, tx);

      return createAsset(
        {
          organizationId,
          kind: HTML_PAGE_ASSET_KIND,
          provider: 'upload',
          storageProvider: 's3',
          storageKey,
          mimeType: HTML_PAGE_MIME_TYPE,
          byteSize: body.byteLength,
          title: name,
          status: 'active',
          metadata: { source: HTML_PAGE_SOURCE },
          createdByProfileId: profileId
        },
        tx
      );
    });
  } catch (error) {
    await deleteFromS3({ Bucket: config.bucketDocuments, Key: storageKey });
    throw error;
  }

  return { name, assetId: asset.id, size: body.byteLength };
}

/**
 * Reads an HTML page asset's markup. Pass `organizationId` to require the asset to belong to it.
 * @returns null when the asset is missing, is not an HTML page, or its file is gone.
 */
export async function readHtmlPage(assetId: string, organizationId?: string): Promise<string | null> {
  const asset = await getAssetById(assetId, organizationId);
  if (!asset?.storageKey || !isHtmlPageAsset(asset)) return null;

  const config = getStorageConfig();
  const result = await getFromS3({ Bucket: config.bucketDocuments, Key: asset.storageKey });
  if (!result.success || !result.data?.Body) return null;

  return (await result.data.Body.transformToString('utf-8')) as string;
}

/**
 * Deletes an HTML page that no block ended up using, with its stored file, so a failed block write leaves nothing behind.
 * A page another lesson adopted in the meantime is kept.
 */
export async function discardHtmlPage(assetId: string, organizationId: string): Promise<void> {
  const asset = await db.transaction(async (tx) => {
    const locked = await lockAssetForDelete(assetId, organizationId, tx);
    if (!locked) return null;

    const usages = await listAssetUsagesByAsset(assetId, organizationId);
    if (usages.length > 0) return null;

    return deleteAsset(assetId, organizationId, tx);
  });
  if (!asset?.storageKey) return;

  await deleteFromS3({ Bucket: getStorageConfig().bucketDocuments, Key: asset.storageKey });
}

/**
 * Renames an HTML page in the organization library. Every block that shows the page picks up the new name.
 * @returns the page reference, or null when the page is missing or belongs to another organization.
 */
export async function renameHtmlPage(assetId: string, organizationId: string, name: string): Promise<THtmlPage | null> {
  const asset = await getAssetById(assetId, organizationId);
  if (!asset || !isHtmlPageAsset(asset)) return null;

  const renamed = await updateAsset(assetId, organizationId, { title: name });
  if (!renamed) return null;

  return { name, assetId, size: renamed.byteSize ?? 0 };
}

/**
 * The reference a block stores for an HTML page in the organization library.
 * @returns null when the page is missing, is not an HTML page, or belongs to another organization.
 */
export async function getHtmlPageReference(assetId: string, organizationId: string): Promise<THtmlPage | null> {
  const asset = await getAssetById(assetId, organizationId);
  if (!asset || !isHtmlPageAsset(asset)) return null;

  return { name: asset.title ?? '', assetId, size: asset.byteSize ?? 0 };
}

/**
 * Whether one of the lesson's blocks shows the HTML page.
 */
export async function lessonShowsHtmlPage(lessonId: string, assetId: string): Promise<boolean> {
  const rows = await listLessonBlockRows(lessonId);

  return rows.some(({ block }) => {
    const data = (block.data ?? {}) as Record<string, unknown>;

    return block.type === 'html' && data.assetId === assetId;
  });
}
