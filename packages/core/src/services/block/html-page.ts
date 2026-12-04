import { randomUUID } from 'node:crypto';

import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { createAsset, deleteAsset, getAssetById } from '@cio/db/queries/assets';
import * as schema from '@cio/db/schema';
import type { TAsset } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { HTML_BLOCK_NAME_MAX_LENGTH, HTML_PAGE_MAX_BYTES, type THtmlPage } from '@cio/utils/validation/block';
import { and, eq, isNotNull, ne, or, sql } from 'drizzle-orm';

import { getStorageConfig } from '../../config/storage';
import { deleteFromS3, getFromS3, uploadToS3 } from '../../utils/s3';

const HTML_PAGE_SOURCE = 'html_block';
const HTML_PAGE_MIME_TYPE = 'text/html';

function isHtmlPageAsset(asset: TAsset): boolean {
  const metadata = (asset.metadata ?? {}) as Record<string, unknown>;

  return asset.mimeType === HTML_PAGE_MIME_TYPE && metadata.source === HTML_PAGE_SOURCE && asset.status === 'active';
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
 * the asset record cannot be created. Throws HTML_TOO_LARGE past {@link HTML_PAGE_MAX_BYTES}.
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
    asset = await createAsset({
      organizationId,
      kind: 'document',
      provider: 'upload',
      storageProvider: 's3',
      storageKey,
      mimeType: HTML_PAGE_MIME_TYPE,
      byteSize: body.byteLength,
      title: name,
      status: 'active',
      metadata: { source: HTML_PAGE_SOURCE },
      createdByProfileId: profileId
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
 * Whether a block placed in a lesson, or an attachment to a lesson or another target, uses the asset. A lesson can
 * attach any block of its organisation, so a page may show in several courses. Lessons of `exceptCourseId` do not count.
 */
async function assetInUse(
  assetId: string,
  exceptCourseId: string | undefined,
  dbClient: DbOrTxClient
): Promise<boolean> {
  const outsideCourse = exceptCourseId ? sql`${schema.lesson.courseId} is distinct from ${exceptCourseId}` : undefined;
  const [placed] = await dbClient
    .select({ id: schema.block.id })
    .from(schema.block)
    .innerJoin(schema.blockPlacement, eq(schema.blockPlacement.blockId, schema.block.id))
    .innerJoin(schema.lesson, eq(schema.lesson.id, schema.blockPlacement.lessonId))
    .where(and(sql`${schema.block.data} ->> 'assetId' = ${assetId}`, outsideCourse))
    .limit(1);
  if (placed) return true;

  const [attached] = await dbClient
    .select({ id: schema.assetUsage.id })
    .from(schema.assetUsage)
    .leftJoin(schema.lesson, sql`${schema.lesson.id}::text = ${schema.assetUsage.targetId}`)
    .where(
      and(
        eq(schema.assetUsage.assetId, assetId),
        or(ne(schema.assetUsage.targetType, 'lesson'), and(isNotNull(schema.lesson.id), outsideCourse))
      )
    )
    .limit(1);

  return !!attached;
}

/**
 * Deletes an HTML page nothing uses, with its stored file, so a failed write leaves nothing behind; a page a block still
 * shows is kept. Lessons of `exceptCourseId` do not count. The check and the delete hold the asset's row lock, which a
 * block taking the page also waits for when it records the use, so a page cannot be taken while it is deleted.
 */
export async function discardHtmlPage(assetId: string, organizationId: string, exceptCourseId?: string): Promise<void> {
  const asset = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: schema.asset.id })
      .from(schema.asset)
      .where(and(eq(schema.asset.id, assetId), eq(schema.asset.organizationId, organizationId)))
      .for('update');
    if (!locked || (await assetInUse(assetId, exceptCourseId, tx))) return null;

    return deleteAsset(assetId, organizationId, tx);
  });
  if (!asset?.storageKey) return;

  await deleteFromS3({ Bucket: getStorageConfig().bucketDocuments, Key: asset.storageKey });
}
