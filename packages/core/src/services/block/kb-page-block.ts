import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  BLOCK_DEFINITIONS,
  blockHasLocalizedContent,
  listBlockMedia,
  type TBlockCreate,
  type TBlockDuplicate,
  type TBlockMediaKind,
  type TBlockType,
  type TPlacementMove,
  ZAccordionBlockData
} from '@cio/utils/validation/block';
import type { TLocale } from '@cio/db/types';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  bumpBlockVersionIfVersion,
  copyBlockLocales,
  createBlock,
  createPlacement,
  deletePlacements,
  getBlockLocale,
  getKbPageBlockScope,
  getOwnerBlockRow,
  getOwnerPlacementPositions,
  getPlacementWithBlock,
  listBlockLocales,
  listOwnerBlockRows,
  lockOwnerBlockPositions,
  softDeleteBlocksWithoutPlacements,
  updateBlockDataIfVersion,
  updateKbPageBlockText,
  recordKbPageBlockTextVersion,
  updatePlacement,
  upsertBlockLocale,
  type LessonBlockRow
} from '@cio/db/queries/block';
import { createAssetUsage, deleteAssetUsagesByTargetSlots } from '@cio/db/queries/assets';
import { ensureKbHeadingIds, renewKbHeadingIds } from '@cio/utils/functions/kb-heading-anchors';
import { sanitizeOptionalHtml } from '../../utils/sanitize-html';
import {
  assertAssetsBelongToOrganization,
  DEFAULT_BLOCK_LOCALE,
  hydrateSingleBlock,
  saveLocalizedContent,
  validatedBlockData,
  type BlockActor
} from './block';
import { enrichBlocksMedia, loadKbPageBlocks, type LessonBlock } from './block-view';
import { positionForAnchor } from './positions';

const KB_PAGE_MEDIA_SLOTS = {
  video: 'kb_page_video',
  document: 'kb_page_document',
  html: 'kb_page_html'
} as const satisfies Record<TBlockMediaKind, string>;

/** Kb pages are written in one locale; the page has no language switcher. */
export const KB_PAGE_BLOCK_LOCALE: TLocale = DEFAULT_BLOCK_LOCALE;

/** Gives the headings of a block copied onto the same page their own ids, so links to a section stay unambiguous. */
async function renewCopiedHeadingIds(blockId: string, dbClient: DbOrTxClient): Promise<void> {
  const copied = await getBlockLocale(blockId, KB_PAGE_BLOCK_LOCALE, dbClient);
  if (!copied?.content) return;

  const content = renewKbHeadingIds(copied.content);
  if (content === copied.content) return;

  await upsertBlockLocale({ blockId, locale: KB_PAGE_BLOCK_LOCALE, content }, dbClient);
}

/** Sanitized page HTML whose headings all carry a stable id, so links to a section survive the heading's rename. */
function toStoredKbPageHtml(html: string | null | undefined): string {
  return ensureKbHeadingIds(sanitizeOptionalHtml(html) ?? '');
}

async function requireKbPageOrganization(kbPageId: string, dbClient: DbOrTxClient): Promise<string> {
  const scope = await getKbPageBlockScope(kbPageId, dbClient);
  if (!scope) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return scope.organizationId;
}

async function requireKbPageBlockRow(kbPageId: string, blockId: string, dbClient: DbOrTxClient) {
  const row = await getOwnerBlockRow({ kbPageId }, blockId, dbClient);
  if (!row) {
    throw new AppError('Block not found in this page', ErrorCodes.BLOCK_NOT_FOUND, 404);
  }

  return row;
}

async function requirePlacementInKbPage(
  kbPageId: string,
  placementId: string,
  dbClient: DbOrTxClient
): Promise<LessonBlockRow> {
  const row = await getPlacementWithBlock(placementId, dbClient);
  if (!row || row.placement.kbPageId !== kbPageId) {
    throw new AppError('Block placement not found in this page', ErrorCodes.BLOCK_PLACEMENT_NOT_FOUND, 404);
  }

  return row;
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** An accordion's item titles and text, so search and Ask find answers inside closed items. */
function accordionPlainText(data: unknown): string[] {
  const parsed = ZAccordionBlockData.safeParse(data);
  if (!parsed.success) return [];

  return parsed.data.items.flatMap((item) => [item.title, item.body]);
}

/**
 * Rewrites what follows from a kb page's blocks: its media usage rows, so the media library keeps
 * the videos and documents the page plays, and its search text, joined from the blocks' written content.
 */
async function syncKbPageFromBlocks(
  kbPageId: string,
  organizationId: string,
  actorProfileId: string | null,
  dbClient: DbOrTxClient,
  options: { recordVersion?: boolean } = {}
): Promise<void> {
  const rows = await listOwnerBlockRows({ kbPageId }, dbClient);
  await deleteAssetUsagesByTargetSlots('kb_page', kbPageId, Object.values(KB_PAGE_MEDIA_SLOTS), dbClient);

  const seen = new Set<string>();
  const mediaItems = rows.flatMap((row) => listBlockMedia(row.block.type, row.block.data));
  for (const [position, item] of mediaItems.entries()) {
    const assetId = typeof item.data.assetId === 'string' ? item.data.assetId : '';
    if (!assetId) continue;

    const slotType = KB_PAGE_MEDIA_SLOTS[item.media];
    const usageKey = `${slotType}:${assetId}`;
    if (seen.has(usageKey)) continue;
    seen.add(usageKey);

    await createAssetUsage(
      {
        organizationId,
        assetId,
        targetType: 'kb_page',
        targetId: kbPageId,
        slotType,
        slotKey: null,
        position,
        createdByProfileId: actorProfileId
      },
      dbClient
    );
  }

  const textBlockIds = rows.filter((row) => blockHasLocalizedContent(row.block.type)).map((row) => row.block.id);
  const locales = await listBlockLocales(textBlockIds, dbClient);
  const contentByBlock = new Map(
    locales.filter((locale) => locale.locale === KB_PAGE_BLOCK_LOCALE).map((locale) => [locale.blockId, locale.content])
  );
  const content = textBlockIds
    .map((blockId) => contentByBlock.get(blockId))
    .filter((html): html is string => typeof html === 'string' && html.length > 0)
    .join('\n');

  const accordionText = rows
    .filter((row) => row.block.type === 'accordion')
    .flatMap((row) => accordionPlainText(row.block.data));
  const plainText = htmlToPlainText([content, ...accordionText].join(' '));

  const { previousContent } = await updateKbPageBlockText(
    kbPageId,
    { content, plainText, updatedBy: actorProfileId },
    dbClient
  );

  const recordVersion = options.recordVersion ?? true;
  if (recordVersion && actorProfileId && (previousContent ?? '') !== content) {
    await recordKbPageBlockTextVersion(
      kbPageId,
      { oldContent: previousContent, newContent: content, changedBy: actorProfileId },
      dbClient
    );
  }
}

/**
 * Lists a kb page's blocks in display order with media URLs resolved.
 */
export async function getKbPageBlocks(kbPageId: string): Promise<LessonBlock[]> {
  const blocks = await loadKbPageBlocks(kbPageId);

  return enrichBlocksMedia(blocks);
}

/**
 * Runs `addBlocks` in one transaction that holds the page's block lock, only while the page has no blocks, so two
 * concurrent fills cannot both add content.
 * @throws AppError 409 when the page already has blocks.
 */
export async function fillEmptyKbPageBlocks(
  kbPageId: string,
  addBlocks: (tx: DbOrTxClient) => Promise<void>
): Promise<void> {
  await db.transaction(async (tx) => {
    await lockOwnerBlockPositions({ kbPageId }, tx);
    const existing = await listOwnerBlockRows({ kbPageId }, tx);

    if (existing.length > 0) {
      throw new AppError('Templates can only fill an empty page', ErrorCodes.VALIDATION_ERROR, 409);
    }

    await addBlocks(tx);
  });
}

/**
 * Creates a block and places it on the kb page, at the end unless an anchor is given.
 * @throws AppError for an invalid payload, an unknown anchor or a missing page.
 */
export async function createKbPageBlock(
  kbPageId: string,
  input: TBlockCreate,
  options: BlockActor & { recordVersion?: boolean } = {},
  dbClient?: DbOrTxClient
): Promise<LessonBlock> {
  const actorProfileId = options.actorProfileId ?? null;
  const data = validatedBlockData(input.type, input.data);

  const run = async (tx: DbOrTxClient) => {
    const organizationId = await requireKbPageOrganization(kbPageId, tx);
    await assertAssetsBelongToOrganization(input.type, data, organizationId, tx);
    await lockOwnerBlockPositions({ kbPageId }, tx);

    const ordered = await getOwnerPlacementPositions({ kbPageId }, tx);
    const position = positionForAnchor(ordered, input);
    const block = await createBlock({ organizationId, type: input.type, data, createdBy: actorProfileId }, tx);

    if (BLOCK_DEFINITIONS[input.type].localizedContent) {
      const content = toStoredKbPageHtml(input.content);
      await saveLocalizedContent(block.id, KB_PAGE_BLOCK_LOCALE, content, { authorId: actorProfileId }, tx);
    }

    const placement = await createPlacement({ kbPageId, blockId: block.id, position }, tx);
    await syncKbPageFromBlocks(kbPageId, organizationId, actorProfileId, tx, { recordVersion: options.recordVersion });

    return { placement, block };
  };

  const created = dbClient ? await run(dbClient) : await db.transaction(run);

  return hydrateSingleBlock(created.placement, created.block);
}

/**
 * Replaces a block's data when `expectedVersion` is current.
 * @throws AppError 409 BLOCK_VERSION_CONFLICT when someone else saved first.
 */
export async function updateKbPageBlock(
  kbPageId: string,
  blockId: string,
  input: { data: Record<string, unknown>; expectedVersion: number },
  options: BlockActor = {}
): Promise<LessonBlock> {
  const updated = await db.transaction(async (tx) => {
    const organizationId = await requireKbPageOrganization(kbPageId, tx);
    const row = await requireKbPageBlockRow(kbPageId, blockId, tx);
    const type = row.block.type as TBlockType;
    const data = validatedBlockData(type, input.data);
    await assertAssetsBelongToOrganization(type, data, organizationId, tx);

    const block = await updateBlockDataIfVersion(blockId, data, input.expectedVersion, tx);
    if (!block) {
      throw new AppError('This block was changed by someone else', ErrorCodes.BLOCK_VERSION_CONFLICT, 409);
    }

    await syncKbPageFromBlocks(kbPageId, organizationId, options.actorProfileId ?? null, tx);

    return { placement: row.placement, block };
  });

  return hydrateSingleBlock(updated.placement, updated.block);
}

/**
 * Saves a block's written content and records a version snapshot.
 * @throws AppError 409 BLOCK_VERSION_CONFLICT when `expectedVersion` is stale, 400 for types without written content.
 */
export async function updateKbPageBlockLocale(
  kbPageId: string,
  blockId: string,
  locale: TLocale,
  input: { content: string; expectedVersion: number },
  options: BlockActor = {}
): Promise<LessonBlock> {
  const updated = await db.transaction(async (tx) => {
    const organizationId = await requireKbPageOrganization(kbPageId, tx);
    const row = await requireKbPageBlockRow(kbPageId, blockId, tx);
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
      toStoredKbPageHtml(input.content),
      { authorId: options.actorProfileId ?? null, source: options.source },
      tx
    );
    await syncKbPageFromBlocks(kbPageId, organizationId, options.actorProfileId ?? null, tx);

    return { placement: row.placement, block };
  });

  return hydrateSingleBlock(updated.placement, updated.block);
}

/**
 * Moves a placement next to another one on the same kb page.
 */
export async function moveKbPagePlacement(
  kbPageId: string,
  placementId: string,
  anchor: TPlacementMove
): Promise<LessonBlock> {
  const moved = await db.transaction(async (tx) => {
    const organizationId = await requireKbPageOrganization(kbPageId, tx);
    const row = await requirePlacementInKbPage(kbPageId, placementId, tx);
    if (anchor.beforePlacementId === placementId || anchor.afterPlacementId === placementId) {
      throw new AppError('A block cannot be moved relative to itself', ErrorCodes.VALIDATION_ERROR, 400);
    }

    await lockOwnerBlockPositions({ kbPageId }, tx);

    const ordered = (await getOwnerPlacementPositions({ kbPageId }, tx)).filter((entry) => entry.id !== placementId);
    const position = positionForAnchor(ordered, anchor);
    const placement = await updatePlacement(placementId, { position }, tx);
    if (!placement) {
      throw new AppError('Block placement not found', ErrorCodes.BLOCK_PLACEMENT_NOT_FOUND, 404);
    }

    await syncKbPageFromBlocks(kbPageId, organizationId, null, tx);

    return { placement, block: row.block };
  });

  return hydrateSingleBlock(moved.placement, moved.block);
}

/**
 * Removes a placement from the kb page and soft-deletes the block, which no other list uses.
 */
export async function removeKbPagePlacement(
  kbPageId: string,
  placementId: string,
  options: BlockActor = {}
): Promise<{ blockId: string; blockDeleted: boolean }> {
  return db.transaction(async (tx) => {
    const organizationId = await requireKbPageOrganization(kbPageId, tx);
    const row = await requirePlacementInKbPage(kbPageId, placementId, tx);

    await deletePlacements([placementId], tx);
    const deletedBlocks = await softDeleteBlocksWithoutPlacements([row.block.id], tx);
    await syncKbPageFromBlocks(kbPageId, organizationId, options.actorProfileId ?? null, tx);

    return { blockId: row.block.id, blockDeleted: deletedBlocks.length > 0 };
  });
}

/**
 * Copies a block and places the copy right after the original.
 */
export async function duplicateKbPageBlock(
  kbPageId: string,
  blockId: string,
  input: TBlockDuplicate,
  options: BlockActor = {}
): Promise<LessonBlock> {
  const actorProfileId = options.actorProfileId ?? null;

  const duplicated = await db.transaction(async (tx) => {
    const organizationId = await requireKbPageOrganization(kbPageId, tx);
    const row = await requireKbPageBlockRow(kbPageId, blockId, tx);
    if (input.replacePlacementId) {
      throw new AppError('Blocks on a page are never shared', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const copy = await createBlock(
      {
        organizationId,
        type: row.block.type,
        schemaVersion: row.block.schemaVersion,
        data: row.block.data,
        createdBy: actorProfileId
      },
      tx
    );
    await copyBlockLocales(blockId, copy.id, tx);
    await renewCopiedHeadingIds(copy.id, tx);

    await lockOwnerBlockPositions({ kbPageId }, tx);
    const ordered = await getOwnerPlacementPositions({ kbPageId }, tx);
    const position = positionForAnchor(ordered, { afterPlacementId: row.placement.id });
    const placement = await createPlacement({ kbPageId, blockId: copy.id, position }, tx);

    await syncKbPageFromBlocks(kbPageId, organizationId, actorProfileId, tx);

    return { placement, block: copy };
  });

  return hydrateSingleBlock(duplicated.placement, duplicated.block);
}

/**
 * Copies every block of one kb page onto another, in order. Used when a page is created from a template.
 */
export async function copyKbPageBlocks(
  fromKbPageId: string,
  toKbPageId: string,
  actorProfileId: string | null,
  dbClient: DbOrTxClient
): Promise<void> {
  const organizationId = await requireKbPageOrganization(toKbPageId, dbClient);
  const rows = await listOwnerBlockRows({ kbPageId: fromKbPageId }, dbClient);
  await lockOwnerBlockPositions({ kbPageId: toKbPageId }, dbClient);

  for (const row of rows) {
    const copy = await createBlock(
      {
        organizationId,
        type: row.block.type,
        schemaVersion: row.block.schemaVersion,
        data: row.block.data,
        createdBy: actorProfileId
      },
      dbClient
    );
    await copyBlockLocales(row.block.id, copy.id, dbClient);
    await createPlacement({ kbPageId: toKbPageId, blockId: copy.id, position: row.placement.position }, dbClient);
  }

  await syncKbPageFromBlocks(toKbPageId, organizationId, actorProfileId, dbClient);
}

/**
 * Replaces every block on a kb page with the given ones, in order, inside one transaction.
 * Used by source sync, which rewrites a page whenever its source changes. `withinTransaction` runs first in the
 * same transaction, so the caller can lock and record its own state atomically with the new blocks.
 * It records no page version: the caller records its own.
 */
export async function replaceKbPageBlocks(
  kbPageId: string,
  inputs: TBlockCreate[],
  options: BlockActor & { withinTransaction?: (tx: DbOrTxClient) => Promise<void> } = {}
): Promise<void> {
  const actorProfileId = options.actorProfileId ?? null;

  await db.transaction(async (tx) => {
    await options.withinTransaction?.(tx);
    const organizationId = await requireKbPageOrganization(kbPageId, tx);
    await lockOwnerBlockPositions({ kbPageId }, tx);

    const existing = await listOwnerBlockRows({ kbPageId }, tx);
    await deletePlacements(
      existing.map((row) => row.placement.id),
      tx
    );
    await softDeleteBlocksWithoutPlacements(
      existing.map((row) => row.block.id),
      tx
    );

    for (const input of inputs) {
      await createKbPageBlock(kbPageId, input, { actorProfileId, recordVersion: false }, tx);
    }
    await syncKbPageFromBlocks(kbPageId, organizationId, actorProfileId, tx, { recordVersion: false });
  });
}

/**
 * Makes `html` the whole written body of a text-only kb page, in one transaction: the first text block takes it and
 * the other text blocks are removed, or a note is created when the page has no blocks. Every block is version-checked
 * while the page's positions are locked, so a concurrent block edit fails the call instead of being lost.
 * @throws AppError 409 KB_PAGE_HAS_RICH_BLOCKS when the page holds a block without written content, 409
 *   BLOCK_VERSION_CONFLICT when a block changed during the call.
 */
export async function replaceKbPageText(kbPageId: string, html: string, options: BlockActor = {}): Promise<void> {
  const actorProfileId = options.actorProfileId ?? null;

  await db.transaction(async (tx) => {
    const organizationId = await requireKbPageOrganization(kbPageId, tx);
    await lockOwnerBlockPositions({ kbPageId }, tx);

    const rows = await listOwnerBlockRows({ kbPageId }, tx);
    if (rows.some((row) => !blockHasLocalizedContent(row.block.type))) {
      throw new AppError(
        'This page holds blocks other than text; edit it in the dashboard',
        ErrorCodes.KB_PAGE_HAS_RICH_BLOCKS,
        409,
        'content'
      );
    }

    const [first, ...rest] = rows;
    if (!first) {
      if (html) {
        await createKbPageBlock(kbPageId, { type: 'note', data: {}, content: html }, options, tx);
      }

      return;
    }

    for (const row of rows) {
      const bumped = await bumpBlockVersionIfVersion(row.block.id, row.block.version, tx);
      if (!bumped) {
        throw new AppError('This block was changed by someone else', ErrorCodes.BLOCK_VERSION_CONFLICT, 409);
      }
    }

    const sanitized = toStoredKbPageHtml(html);
    await saveLocalizedContent(first.block.id, KB_PAGE_BLOCK_LOCALE, sanitized, { authorId: actorProfileId }, tx);

    const removedPlacementIds = rest.map((row) => row.placement.id);
    const removedBlockIds = rest.map((row) => row.block.id);
    await deletePlacements(removedPlacementIds, tx);
    await softDeleteBlocksWithoutPlacements(removedBlockIds, tx);
    await syncKbPageFromBlocks(kbPageId, organizationId, actorProfileId, tx);
  });
}
