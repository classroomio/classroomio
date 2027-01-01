import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  BLOCK_DEFINITIONS,
  blockHasLocalizedContent,
  listBlockMedia,
  parseBlockData,
  stripStoredVideoThumbnails,
  type TBlockAttach,
  type TBlockCreate,
  type TBlockDuplicate,
  type TBlockLibraryQuery,
  type TBlockMediaKind,
  type TBlockType,
  type TPlacementMove,
  type TPlacementUpdate
} from '@cio/utils/validation/block';
import type { TBlock, TBlockLocale, TBlockPlacement, TLocale } from '@cio/db/types';
import type { TBlockChangeSource, TLessonVersionIntent } from '@cio/utils/constants/lesson-version';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  bumpBlockVersion,
  bumpBlockVersionIfVersion,
  copyBlockLocales,
  countBlockPlacements,
  createBlock,
  createPlacement,
  softDeleteBlocksWithoutPlacements,
  deletePlacements,
  getBlockById,
  getBlockUsages,
  getBlockVersionById,
  getBlockVersionHistory,
  getLessonBlockRow,
  getLessonBlockScope,
  getPlacementCountsByBlockIds,
  getPlacementPositions,
  getPlacementWithBlock,
  listBlockLocales,
  listLessonBlockRows,
  listLessonIdsForBlock,
  listOrganizationBlocks,
  lockLessonBlockPositions,
  repointPlacement,
  touchLessonsUpdatedAt,
  updateBlockDataIfVersion,
  updatePlacement,
  upsertBlockLocale,
  type BlockUsage,
  type LessonBlockRow,
  type LessonBlockScope,
  type TBlockVersionPage,
  type TBlockVersionCursor
} from '@cio/db/queries/block';
import {
  createAssetUsage,
  getActiveAssetBySourceUrl,
  deleteAssetUsagesByTargetSlots,
  getAssetsByIds,
  getAssetOrganizationIdsByAssetIds,
  getAssetOrganizationIdsByStorageKeys,
  lockAssetForUsage
} from '@cio/db/queries/assets';
import { touchCourseUpdatedAt } from '@cio/db/queries/course';
import { VIDEO_MAKER_ASSET_PROVIDER } from '@cio/utils/validation/assets';
import { sanitizeOptionalHtml } from '../../utils/sanitize-html';
import { readOrganizationIdFromFileKey, resolveFileKeyOwnerOrganizationIds } from '../../utils/upload';
import { recordBlockLocaleVersion } from './block-version';
import { ensureLessonRevisionBaseline, recordLessonRevision } from './lesson-revision';
import { enrichBlocksMedia, loadLessonBlocks, toLessonBlock, type LessonBlock } from './block-view';
import { canonicalImageUrl, registerImageAsset } from './image-assets';
import { positionForAnchor } from './positions';

const LESSON_MEDIA_SLOTS = {
  video: 'lesson_video',
  document: 'lesson_document',
  html: 'lesson_html',
  video_maker: 'lesson_video_maker'
} as const satisfies Record<TBlockMediaKind, string>;
const LESSON_IMAGE_SLOT = 'lesson_image';
const DEFAULT_LOCALE: TLocale = 'en';

export interface BlockActor {
  actorProfileId?: string | null;
  /** Who made the changes: a dashboard edit, the AI assistant, or a restore. Defaults to `editor`. */
  source?: TBlockChangeSource;
  /** Name of the AI client or integration behind an `mcp` or `api` change. */
  clientName?: string | null;
  /** Ties every snapshot and revision of one write batch together, e.g. an assistant run. */
  changeSetId?: string | null;
}

async function requireLessonScope(lessonId: string, dbClient: DbOrTxClient): Promise<LessonBlockScope> {
  const scope = await getLessonBlockScope(lessonId, dbClient);
  if (!scope) {
    throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
  }

  return scope;
}

async function requireLessonBlockRow(
  lessonId: string,
  blockId: string,
  dbClient: DbOrTxClient
): Promise<LessonBlockRow> {
  const row = await getLessonBlockRow(lessonId, blockId, dbClient);
  if (!row) {
    throw new AppError('Block not found in this lesson', ErrorCodes.BLOCK_NOT_FOUND, 404);
  }

  return row;
}

async function requirePlacementInLesson(
  lessonId: string,
  placementId: string,
  dbClient: DbOrTxClient
): Promise<LessonBlockRow> {
  const row = await getPlacementWithBlock(placementId, dbClient);
  if (!row || row.placement.lessonId !== lessonId) {
    throw new AppError('Block placement not found in this lesson', ErrorCodes.BLOCK_PLACEMENT_NOT_FOUND, 404);
  }

  return row;
}

function validatedBlockData(type: TBlockType, data: unknown): Record<string, unknown> {
  const parsed = parseBlockData(type, data);
  if (!parsed) {
    throw new AppError(`Invalid data for a ${type} block`, ErrorCodes.BLOCK_INVALID_DATA, 400);
  }

  return stripStoredVideoThumbnails(type, parsed as Record<string, unknown>);
}

/**
 * True when every owner of the key is this organization. A key nobody owns counts as owned.
 */
async function isStorageKeyOwnedBy(key: string, organizationId: string, dbClient: DbOrTxClient): Promise<boolean> {
  const prefix = readOrganizationIdFromFileKey(key);
  const prefixAssetOwners = await getAssetOrganizationIdsByAssetIds(prefix ? [prefix] : [], dbClient);
  const claimingOwners = await getAssetOrganizationIdsByStorageKeys(prefix ? [] : [key], dbClient);
  const ownerOrganizationIds = resolveFileKeyOwnerOrganizationIds(key, {
    prefixAssetOrganizationId: prefix ? prefixAssetOwners.get(prefix) : undefined,
    claimingOrganizationIds: claimingOwners.get(key)
  });

  return ownerOrganizationIds.every((ownerOrganizationId) => ownerOrganizationId === organizationId);
}

async function assertAssetsBelongToOrganization(
  type: TBlockType,
  data: Record<string, unknown>,
  organizationId: string,
  dbClient: DbOrTxClient
): Promise<void> {
  for (const item of listBlockMedia(type, data)) {
    const assetId = typeof item.data.assetId === 'string' ? item.data.assetId : '';
    if (assetId) {
      const asset = await lockAssetForUsage(assetId, organizationId, dbClient);
      if (!asset) {
        throw new AppError('Asset not found', ErrorCodes.BLOCK_INVALID_DATA, 400);
      }

      const isVideoMakerAsset = asset.provider === VIDEO_MAKER_ASSET_PROVIDER;
      if (isVideoMakerAsset !== (item.media === 'video_maker')) {
        throw new AppError('This block cannot show that asset', ErrorCodes.BLOCK_INVALID_DATA, 400);
      }
    }

    const storageKey = typeof item.data.key === 'string' ? item.data.key : '';
    if (storageKey && !(await isStorageKeyOwnedBy(storageKey, organizationId, dbClient))) {
      throw new AppError('File not found', ErrorCodes.BLOCK_INVALID_DATA, 400);
    }
  }
}

/**
 * Rewrites the lesson's media usage rows from the videos and documents its blocks play, including
 * videos kept inside a block such as a tab, so the media library reflects what each lesson plays.
 * Media that is deleted or belongs to another organization is skipped.
 */
export async function syncLessonAssetUsages(
  lessonId: string,
  organizationId: string,
  actorProfileId: string | null,
  dbClient: DbOrTxClient
): Promise<void> {
  await touchLessonsUpdatedAt([lessonId], dbClient);
  const rows = await listLessonBlockRows(lessonId, dbClient);
  await deleteAssetUsagesByTargetSlots(
    'lesson',
    lessonId,
    [...Object.values(LESSON_MEDIA_SLOTS), LESSON_IMAGE_SLOT],
    dbClient
  );

  const seen = new Set<string>();
  const mediaItems = rows.flatMap((row) => listBlockMedia(row.block.type, row.block.data));
  const assetIds = mediaItems.flatMap(({ data }) =>
    typeof data.assetId === 'string' && data.assetId ? data.assetId : []
  );
  const ownedAssets = await getAssetsByIds([...new Set(assetIds)], organizationId, dbClient);
  const ownedIds = new Set(ownedAssets.map(({ id }) => id));
  for (const [position, item] of mediaItems.entries()) {
    const assetId = typeof item.data.assetId === 'string' ? item.data.assetId : '';
    if (!ownedIds.has(assetId)) continue;

    const slotType = LESSON_MEDIA_SLOTS[item.media];

    const usageKey = `${slotType}:${assetId}`;
    if (seen.has(usageKey)) continue;
    seen.add(usageKey);

    await createAssetUsage(
      {
        organizationId,
        assetId,
        targetType: 'lesson',
        targetId: lessonId,
        slotType,
        slotKey: null,
        position,
        createdByProfileId: actorProfileId
      },
      dbClient
    );
  }

  const imageUrls = new Set(
    rows.flatMap((row) => (row.block.type === 'image' ? [String((row.block.data as { url?: unknown }).url ?? '')] : []))
  );
  let imagePosition = 0;
  const linkedImageAssetIds = new Set<string>();
  for (const url of imageUrls) {
    const asset = url
      ? await getActiveAssetBySourceUrl(organizationId, 'upload', canonicalImageUrl(url), dbClient)
      : null;
    if (!asset || linkedImageAssetIds.has(asset.id)) continue;

    linkedImageAssetIds.add(asset.id);

    await createAssetUsage(
      {
        organizationId,
        assetId: asset.id,
        targetType: 'lesson',
        targetId: lessonId,
        slotType: LESSON_IMAGE_SLOT,
        slotKey: null,
        position: imagePosition++,
        createdByProfileId: actorProfileId
      },
      dbClient
    );
  }
}

async function registerImageBlockAsset(
  type: TBlockType,
  data: Record<string, unknown>,
  organizationId: string,
  actorProfileId: string | null,
  dbClient: DbOrTxClient
): Promise<void> {
  if (type !== 'image' || typeof data.url !== 'string') return;

  await registerImageAsset({ organizationId, profileId: actorProfileId, url: data.url }, dbClient);
}

async function syncUsagesForBlockLessons(
  blockId: string,
  organizationId: string,
  actorProfileId: string | null,
  dbClient: DbOrTxClient
) {
  const lessonIds = await listLessonIdsForBlock(blockId, dbClient);
  for (const lessonId of lessonIds) {
    await syncLessonAssetUsages(lessonId, organizationId, actorProfileId, dbClient);
  }
}

async function hydrateSingleBlock(placement: TBlockPlacement, block: TBlock): Promise<LessonBlock> {
  const [locales, counts] = await Promise.all([listBlockLocales([block.id]), getPlacementCountsByBlockIds([block.id])]);
  const contents: LessonBlock['contents'] = {};
  for (const locale of locales) {
    contents[locale.locale] = locale.content;
  }

  const [enriched] = await enrichBlocksMedia([toLessonBlock(placement, block, contents, counts.get(block.id) ?? 1)]);

  return enriched;
}

interface LocalizedContentOptions {
  authorId: string | null;
  intent?: TLessonVersionIntent;
  label?: string | null;
  source?: TBlockChangeSource;
  clientName?: string | null;
  changeSetId?: string | null;
}

async function saveLocalizedContent(
  blockId: string,
  locale: TLocale,
  content: string | null,
  options: LocalizedContentOptions,
  dbClient: DbOrTxClient
): Promise<TBlockLocale> {
  const saved = await upsertBlockLocale({ blockId, locale, content }, dbClient);

  await recordBlockLocaleVersion({
    blockLocaleId: saved.id,
    content: saved.content,
    authorId: options.authorId,
    intent: options.intent ?? 'auto',
    label: options.label ?? null,
    source: options.source,
    clientName: options.clientName,
    changeSetId: options.changeSetId,
    dbClient
  });

  return saved;
}

/**
 * Lists a lesson's blocks in display order with media URLs resolved.
 */
export async function getLessonBlocks(lessonId: string): Promise<LessonBlock[]> {
  try {
    const blocks = await loadLessonBlocks(lessonId);

    return await enrichBlocksMedia(blocks);
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch lesson blocks',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Creates a block and places it in the lesson, at the end unless an anchor is given.
 * @throws AppError for an invalid payload, an unknown anchor or a missing lesson.
 */
export async function createLessonBlock(
  lessonId: string,
  input: TBlockCreate,
  options: BlockActor = {}
): Promise<LessonBlock> {
  const { block } = await createLessonBlockOnce(lessonId, input, null, options);

  return block;
}

/**
 * Creates a block unless the lesson has one of its type whose data `isSame` accepts, and then returns that one.
 * Requests at the same moment get the same block.
 */
export async function createLessonBlockOnce(
  lessonId: string,
  input: TBlockCreate,
  isSame: ((data: Record<string, unknown>) => boolean) | null,
  options: BlockActor = {}
): Promise<{ block: LessonBlock; created: boolean }> {
  const actorProfileId = options.actorProfileId ?? null;
  const data = validatedBlockData(input.type, input.data);

  const result = await db.transaction(async (tx) => {
    const scope = await requireLessonScope(lessonId, tx);
    await ensureLessonRevisionBaseline(lessonId, tx);
    await assertAssetsBelongToOrganization(input.type, data, scope.organizationId, tx);
    await registerImageBlockAsset(input.type, data, scope.organizationId, actorProfileId, tx);
    await lockLessonBlockPositions(lessonId, tx);

    const rows = isSame ? await listLessonBlockRows(lessonId, tx) : [];
    const existing = rows.find(
      ({ block }) => block.type === input.type && isSame?.(block.data as Record<string, unknown>)
    );
    if (existing) return { ...existing, courseId: scope.courseId, created: false };

    const ordered = await getPlacementPositions(lessonId, tx);
    const position = positionForAnchor(ordered, input);
    const block = await createBlock(
      { organizationId: scope.organizationId, type: input.type, data, createdBy: actorProfileId },
      tx
    );

    if (BLOCK_DEFINITIONS[input.type].localizedContent) {
      const content = sanitizeOptionalHtml(input.content) ?? '';
      await saveLocalizedContent(
        block.id,
        input.locale ?? DEFAULT_LOCALE,
        content,
        {
          authorId: actorProfileId,
          source: options.source,
          clientName: options.clientName,
          changeSetId: options.changeSetId
        },
        tx
      );
    }

    const placement = await createPlacement(
      {
        lessonId,
        blockId: block.id,
        position,
        required: input.required ?? false,
        watchThreshold: input.watchThreshold ?? null
      },
      tx
    );

    await syncLessonAssetUsages(lessonId, scope.organizationId, actorProfileId, tx);
    await recordLessonRevision({
      lessonId,
      authorId: actorProfileId,
      source: options.source ?? 'editor',
      clientName: options.clientName,
      changeSetId: options.changeSetId ?? null,
      dbClient: tx
    });

    return { placement, block, courseId: scope.courseId, created: true };
  });

  if (result.created) await touchCourseUpdatedAt(result.courseId);
  const block = await hydrateSingleBlock(result.placement, result.block);

  return { block, created: result.created };
}

/**
 * Places an existing organization block in this lesson; edits to it show up in every lesson that uses it.
 * Bumps the block's version, so an edit read before the block was shared fails with a version conflict.
 */
export async function attachLessonBlock(
  lessonId: string,
  input: TBlockAttach,
  options: BlockActor = {}
): Promise<LessonBlock> {
  const actorProfileId = options.actorProfileId ?? null;

  const attached = await db.transaction(async (tx) => {
    const scope = await requireLessonScope(lessonId, tx);
    await ensureLessonRevisionBaseline(lessonId, tx);
    const block = await getBlockById(input.blockId, tx);
    if (!block || block.organizationId !== scope.organizationId || block.deletedAt) {
      throw new AppError('Block not found', ErrorCodes.BLOCK_NOT_FOUND, 404);
    }

    await lockLessonBlockPositions(lessonId, tx);

    if (await getLessonBlockRow(lessonId, block.id, tx)) {
      throw new AppError('Block is already in this lesson', ErrorCodes.CONFLICT, 409);
    }

    const ordered = await getPlacementPositions(lessonId, tx);
    const position = positionForAnchor(ordered, input);
    const placement = await createPlacement(
      {
        lessonId,
        blockId: block.id,
        position,
        required: input.required ?? false,
        watchThreshold: input.watchThreshold ?? null
      },
      tx
    );
    const sharedBlock = (await bumpBlockVersion(block.id, tx)) ?? block;

    await syncLessonAssetUsages(lessonId, scope.organizationId, actorProfileId, tx);
    await recordLessonRevision({
      lessonId,
      authorId: actorProfileId,
      source: options.source ?? 'editor',
      clientName: options.clientName,
      changeSetId: options.changeSetId ?? null,
      dbClient: tx
    });

    return { placement, block: sharedBlock, courseId: scope.courseId };
  });

  await touchCourseUpdatedAt(attached.courseId);

  return hydrateSingleBlock(attached.placement, attached.block);
}

/**
 * Replaces a block's data when `expectedVersion` is current.
 * @throws AppError 409 BLOCK_VERSION_CONFLICT when someone else saved first.
 */
export async function updateLessonBlock(
  lessonId: string,
  blockId: string,
  input: { data: Record<string, unknown>; expectedVersion: number },
  options: BlockActor = {}
): Promise<LessonBlock> {
  const actorProfileId = options.actorProfileId ?? null;

  const updated = await db.transaction(async (tx) => {
    const scope = await requireLessonScope(lessonId, tx);
    const row = await requireLessonBlockRow(lessonId, blockId, tx);
    const type = row.block.type as TBlockType;
    const data = validatedBlockData(type, input.data);
    await assertAssetsBelongToOrganization(type, data, scope.organizationId, tx);

    const affectedLessonIds = (await listLessonIdsForBlock(blockId, tx)).sort();
    for (const affectedLessonId of affectedLessonIds) {
      await ensureLessonRevisionBaseline(affectedLessonId, tx);
    }

    await registerImageBlockAsset(type, data, scope.organizationId, actorProfileId, tx);

    const block = await updateBlockDataIfVersion(blockId, data, input.expectedVersion, tx);
    if (!block) {
      throw new AppError('This block was changed by someone else', ErrorCodes.BLOCK_VERSION_CONFLICT, 409);
    }

    await syncUsagesForBlockLessons(blockId, scope.organizationId, actorProfileId, tx);
    for (const affectedLessonId of affectedLessonIds) {
      await recordLessonRevision({
        lessonId: affectedLessonId,
        authorId: actorProfileId,
        source: options.source ?? 'editor',
        clientName: options.clientName,
        changeSetId: options.changeSetId ?? null,
        dbClient: tx
      });
    }

    return { placement: row.placement, block, courseId: scope.courseId };
  });

  await touchCourseUpdatedAt(updated.courseId);

  return hydrateSingleBlock(updated.placement, updated.block);
}

/**
 * Saves a block's localized content for one locale and records a version snapshot.
 * @throws AppError 409 BLOCK_VERSION_CONFLICT when `expectedVersion` is stale, 400 for types without localized content.
 */
export async function updateLessonBlockLocale(
  lessonId: string,
  blockId: string,
  locale: TLocale,
  input: {
    content: string;
    expectedVersion: number;
    versionIntent?: TLessonVersionIntent;
    versionLabel?: string | null;
  },
  options: BlockActor = {}
): Promise<LessonBlock> {
  const updated = await db.transaction(async (tx) => {
    const scope = await requireLessonScope(lessonId, tx);
    const row = await requireLessonBlockRow(lessonId, blockId, tx);
    if (!blockHasLocalizedContent(row.block.type)) {
      throw new AppError('This block type has no localized content', ErrorCodes.BLOCK_INVALID_DATA, 400);
    }

    const block = await bumpBlockVersionIfVersion(blockId, input.expectedVersion, tx);
    if (!block) {
      throw new AppError('This block was changed by someone else', ErrorCodes.BLOCK_VERSION_CONFLICT, 409);
    }

    await saveLocalizedContent(
      blockId,
      locale,
      sanitizeOptionalHtml(input.content) ?? '',
      {
        authorId: options.actorProfileId ?? null,
        intent: input.versionIntent,
        label: input.versionLabel,
        source: options.source,
        clientName: options.clientName,
        changeSetId: options.changeSetId
      },
      tx
    );
    await touchLessonsUpdatedAt(await listLessonIdsForBlock(blockId, tx), tx);

    return { placement: row.placement, block, courseId: scope.courseId };
  });

  await touchCourseUpdatedAt(updated.courseId);

  return hydrateSingleBlock(updated.placement, updated.block);
}

/**
 * Updates per-lesson settings (required, watch threshold) of one placement.
 */
export async function updateLessonPlacement(
  lessonId: string,
  placementId: string,
  input: TPlacementUpdate,
  options: BlockActor = {}
): Promise<LessonBlock> {
  const updated = await db.transaction(async (tx) => {
    const scope = await requireLessonScope(lessonId, tx);
    await ensureLessonRevisionBaseline(lessonId, tx);
    const row = await requirePlacementInLesson(lessonId, placementId, tx);
    const placement = await updatePlacement(
      placementId,
      {
        ...(input.required !== undefined ? { required: input.required } : {}),
        ...(input.watchThreshold !== undefined ? { watchThreshold: input.watchThreshold } : {})
      },
      tx
    );
    if (!placement) {
      throw new AppError('Block placement not found', ErrorCodes.BLOCK_PLACEMENT_NOT_FOUND, 404);
    }
    await recordLessonRevision({
      lessonId,
      authorId: options.actorProfileId ?? null,
      source: options.source ?? 'editor',
      clientName: options.clientName,
      changeSetId: options.changeSetId ?? null,
      dbClient: tx
    });
    await touchLessonsUpdatedAt([lessonId], tx);

    return { placement, block: row.block, courseId: scope.courseId };
  });

  await touchCourseUpdatedAt(updated.courseId);

  return hydrateSingleBlock(updated.placement, updated.block);
}

/**
 * Moves a placement next to another one in the same lesson.
 */
export async function moveLessonPlacement(
  lessonId: string,
  placementId: string,
  anchor: TPlacementMove,
  options: BlockActor = {}
): Promise<LessonBlock> {
  const moved = await db.transaction(async (tx) => {
    const scope = await requireLessonScope(lessonId, tx);
    await ensureLessonRevisionBaseline(lessonId, tx);
    const row = await requirePlacementInLesson(lessonId, placementId, tx);
    if (anchor.beforePlacementId === placementId || anchor.afterPlacementId === placementId) {
      throw new AppError('A block cannot be moved relative to itself', ErrorCodes.VALIDATION_ERROR, 400);
    }

    await lockLessonBlockPositions(lessonId, tx);

    const ordered = (await getPlacementPositions(lessonId, tx)).filter((entry) => entry.id !== placementId);
    const position = positionForAnchor(ordered, anchor);
    const placement = await updatePlacement(placementId, { position }, tx);
    if (!placement) {
      throw new AppError('Block placement not found', ErrorCodes.BLOCK_PLACEMENT_NOT_FOUND, 404);
    }

    await syncLessonAssetUsages(lessonId, scope.organizationId, null, tx);
    await recordLessonRevision({
      lessonId,
      authorId: options.actorProfileId ?? null,
      source: options.source ?? 'editor',
      clientName: options.clientName,
      changeSetId: options.changeSetId ?? null,
      dbClient: tx
    });

    return { placement, block: row.block, courseId: scope.courseId };
  });

  await touchCourseUpdatedAt(moved.courseId);

  return hydrateSingleBlock(moved.placement, moved.block);
}

/**
 * Removes a placement from the lesson. A block no other lesson uses is soft-deleted: it is
 * hidden from the library and re-attach flows until the retention purge removes it for good.
 * @returns whether the block was removed from every lesson as an orphan.
 */
export async function removeLessonPlacement(
  lessonId: string,
  placementId: string,
  options: BlockActor = {}
): Promise<{ blockId: string; blockDeleted: boolean }> {
  const removed = await db.transaction(async (tx) => {
    const scope = await requireLessonScope(lessonId, tx);
    await ensureLessonRevisionBaseline(lessonId, tx);
    const row = await requirePlacementInLesson(lessonId, placementId, tx);

    await deletePlacements([placementId], tx);
    const deletedBlocks = await softDeleteBlocksWithoutPlacements([row.block.id], tx);
    await syncLessonAssetUsages(lessonId, scope.organizationId, options.actorProfileId ?? null, tx);
    await recordLessonRevision({
      lessonId,
      authorId: options.actorProfileId ?? null,
      source: options.source ?? 'editor',
      clientName: options.clientName,
      changeSetId: options.changeSetId ?? null,
      dbClient: tx
    });

    return { blockId: row.block.id, blockDeleted: deletedBlocks.length > 0, courseId: scope.courseId };
  });

  await touchCourseUpdatedAt(removed.courseId);

  return { blockId: removed.blockId, blockDeleted: removed.blockDeleted };
}

/**
 * Copies a block. With `replacePlacementId` the copy takes over that placement, detaching this lesson
 * from the shared block; otherwise the copy is placed right after the original.
 */
export async function duplicateLessonBlock(
  lessonId: string,
  blockId: string,
  input: TBlockDuplicate,
  options: BlockActor = {}
): Promise<LessonBlock> {
  const actorProfileId = options.actorProfileId ?? null;

  const duplicated = await db.transaction(async (tx) => {
    const scope = await requireLessonScope(lessonId, tx);
    await ensureLessonRevisionBaseline(lessonId, tx);
    const row = await requireLessonBlockRow(lessonId, blockId, tx);
    if (input.replacePlacementId && input.replacePlacementId !== row.placement.id) {
      throw new AppError('Placement does not use this block', ErrorCodes.BLOCK_PLACEMENT_NOT_FOUND, 404);
    }

    const copy = await createBlock(
      {
        organizationId: scope.organizationId,
        type: row.block.type,
        schemaVersion: row.block.schemaVersion,
        data: row.block.data,
        createdBy: actorProfileId
      },
      tx
    );
    await copyBlockLocales(blockId, copy.id, tx);

    let placement: TBlockPlacement;
    if (input.replacePlacementId) {
      const repointed = await repointPlacement(input.replacePlacementId, copy.id, tx);
      if (!repointed) {
        throw new AppError('Block placement not found', ErrorCodes.BLOCK_PLACEMENT_NOT_FOUND, 404);
      }
      placement = repointed;
    } else {
      await lockLessonBlockPositions(lessonId, tx);
      const ordered = await getPlacementPositions(lessonId, tx);
      const position = positionForAnchor(ordered, { afterPlacementId: row.placement.id });
      placement = await createPlacement(
        {
          lessonId,
          blockId: copy.id,
          position,
          required: row.placement.required,
          watchThreshold: row.placement.watchThreshold
        },
        tx
      );
    }

    await softDeleteBlocksWithoutPlacements([blockId], tx);
    await syncLessonAssetUsages(lessonId, scope.organizationId, actorProfileId, tx);
    await recordLessonRevision({
      lessonId,
      authorId: actorProfileId,
      source: options.source ?? 'editor',
      clientName: options.clientName,
      changeSetId: options.changeSetId ?? null,
      dbClient: tx
    });

    return { placement, block: copy, courseId: scope.courseId };
  });

  await touchCourseUpdatedAt(duplicated.courseId);

  return hydrateSingleBlock(duplicated.placement, duplicated.block);
}

export interface BlockLibraryItem {
  id: string;
  type: TBlockType;
  data: Record<string, unknown>;
  contents: LessonBlock['contents'];
  version: number;
  usageCount: number;
  updatedAt: string;
}

/**
 * Lists the organization's blocks for the reuse picker, newest first.
 */
export async function listBlockLibrary(
  organizationId: string,
  query: TBlockLibraryQuery
): Promise<{ items: BlockLibraryItem[]; total: number }> {
  const { items, total } = await listOrganizationBlocks(organizationId, {
    type: query.type,
    search: query.q,
    page: query.page,
    limit: query.limit
  });

  const localizedIds = items.filter((item) => blockHasLocalizedContent(item.block.type)).map((item) => item.block.id);
  const locales = await listBlockLocales(localizedIds);
  const contentsByBlock = new Map<string, LessonBlock['contents']>();
  for (const locale of locales) {
    const contents = contentsByBlock.get(locale.blockId) ?? {};
    contents[locale.locale] = locale.content;
    contentsByBlock.set(locale.blockId, contents);
  }

  return {
    items: items.map(({ block, usageCount }) => ({
      id: block.id,
      type: block.type as TBlockType,
      data: block.data,
      contents: contentsByBlock.get(block.id) ?? {},
      version: block.version,
      usageCount,
      updatedAt: block.updatedAt
    })),
    total
  };
}

/**
 * Lists every lesson a block appears in.
 * @throws AppError 404 when the block is not in the organization.
 */
export async function getBlockUsageList(organizationId: string, blockId: string): Promise<BlockUsage[]> {
  const block = await getBlockById(blockId);
  if (!block || block.organizationId !== organizationId) {
    throw new AppError('Block not found', ErrorCodes.BLOCK_NOT_FOUND, 404);
  }

  return getBlockUsages(blockId);
}

/**
 * Parses a serialized `<iso timestamp>|<id>` history cursor.
 * @returns undefined for malformed input, so a hand-edited URL restarts at the newest page.
 */
export function parseBlockVersionCursor(cursor?: string): TBlockVersionCursor | undefined {
  if (!cursor) return undefined;

  const separatorIndex = cursor.lastIndexOf('|');
  if (separatorIndex <= 0) return undefined;

  const timestamp = cursor.slice(0, separatorIndex);
  const id = Number(cursor.slice(separatorIndex + 1));
  if (!timestamp || !Number.isInteger(id) || Number.isNaN(new Date(timestamp).getTime())) return undefined;

  return { timestamp, id };
}

/**
 * Pages through a block's localized-content version history for one locale.
 */
export async function getLessonBlockHistory(
  lessonId: string,
  blockId: string,
  locale: TLocale,
  options: { limit: number; cursor?: string }
): Promise<TBlockVersionPage> {
  await requireLessonBlockRow(lessonId, blockId, db);

  return getBlockVersionHistory([blockId], locale, options.limit, parseBlockVersionCursor(options.cursor));
}

/**
 * Writes a past snapshot of a text block back as its current content, as a manual checkpoint.
 * A block shared with other lessons is first replaced in this lesson by its own copy, so the
 * restore never changes lessons the author is not looking at.
 * @returns the block now holding the restored text, and the shared block it replaced, if any.
 * @throws AppError 404 when the block is not in the lesson or the snapshot is not one of its versions.
 */
export async function restoreLessonBlockVersion(
  lessonId: string,
  input: { blockId: string; locale: TLocale; versionId: number },
  options: BlockActor = {}
): Promise<{ blockId: string; detachedFromBlockId: string | null }> {
  const row = await requireLessonBlockRow(lessonId, input.blockId, db);
  if (!blockHasLocalizedContent(row.block.type)) {
    throw new AppError('This block type has no localized content', ErrorCodes.BLOCK_INVALID_DATA, 400);
  }

  const version = await getBlockVersionById(input.versionId, input.blockId, input.locale);
  if (!version) {
    throw new AppError('Version not found for this block', ErrorCodes.NOT_FOUND, 404);
  }

  const restoreActor: BlockActor = {
    ...options,
    source: 'restore',
    changeSetId: options.changeSetId ?? crypto.randomUUID()
  };
  const isShared = (await countBlockPlacements(input.blockId)) > 1;
  const target = isShared
    ? await duplicateLessonBlock(lessonId, input.blockId, { replacePlacementId: row.placement.id }, restoreActor)
    : { id: row.block.id, version: row.block.version };

  await updateLessonBlockLocale(
    lessonId,
    target.id,
    input.locale,
    { content: version.newContent ?? '', expectedVersion: target.version, versionIntent: 'manual' },
    restoreActor
  );

  return { blockId: target.id, detachedFromBlockId: isShared ? input.blockId : null };
}
