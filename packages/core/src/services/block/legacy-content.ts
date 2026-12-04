import { AppError, ErrorCodes } from '@cio/utils/errors';
import type { TLessonSlide, TLessonVideoItem } from '@cio/utils/validation/lesson';
import type { TBlockType } from '@cio/utils/validation/block';
import { parseBlockData } from '@cio/utils/validation/block';
import type { TLocale } from '@cio/db/types';
import type { TBlockChangeSource, TLessonVersionIntent } from '@cio/utils/constants/lesson-version';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  createBlock,
  createPlacement,
  softDeleteBlocksWithoutPlacements,
  deletePlacements,
  getLessonBlockScope,
  getPlacementPositions,
  isBlockPlacedOutsideLesson,
  listLessonBlockRows,
  lockLessonBlockPositions,
  bumpBlockVersionIfVersion,
  listBlockLocales,
  updateBlockDataIfVersion,
  repointPlacement,
  updatePlacement,
  upsertBlockLocale,
  type LessonBlockRow
} from '@cio/db/queries/block';
import { sanitizeOptionalHtml } from '../../utils/sanitize-html';
import type { LessonDocument, LessonVideo } from '../../utils/lesson-media';
import { syncLessonAssetUsages } from './block';
import { recordBlockLocaleVersion } from './block-version';
import { enrichBlocksMedia, loadBlocksForLessons, loadLessonBlocks, type LessonBlock } from './block-view';
import { isSameJson } from './json';
import { positionsAfter, positionsForNewItems } from './positions';
import { ensureLessonRevisionBaseline, recordLessonRevision } from './lesson-revision';

const DEFAULT_LOCALE: TLocale = 'en';

export interface LegacyLessonContent {
  note: string | null;
  /** A snapshot of the note blocks' versions, sent back as `noteVersion` to reject a stale note write. */
  noteVersion: number;
  videos: LessonVideo[];
  documents: LessonDocument[];
  slides: TLessonSlide[];
  /** Deprecated single-slide column, derived from the first slide block so it can never outlive its block. */
  slideUrl: string | null;
  /** Deprecated single-video column; nothing reads it any more. */
  videoUrl: null;
}

export interface LegacyLessonContentPatch {
  /** The lesson's whole text in one locale; `null` removes that locale's text. */
  note?: string | null;
  /** The `noteVersion` the client read; a stale value fails the write with BLOCK_VERSION_CONFLICT. */
  noteVersion?: number;
  videos?: TLessonVideoItem[];
  documents?: LessonDocument[];
  slides?: TLessonSlide[];
}

export const LEGACY_LESSON_CONTENT_KEYS = [
  'note',
  'noteVersion',
  'videos',
  'documents',
  'slides',
  'videoUrl',
  'slideUrl'
] as const;
type LegacyContentKey = (typeof LEGACY_LESSON_CONTENT_KEYS)[number];

/**
 * Separates the deprecated content fields from the lesson columns that are still stored on the lesson row.
 * `videoUrl` and `slideUrl` are dropped: nothing reads them any more.
 */
export function splitLegacyContent<T extends Partial<Record<LegacyContentKey, unknown>>>(
  data: T
): { patch: LegacyLessonContentPatch; rest: Omit<T, LegacyContentKey> } {
  const { note, noteVersion, videos, documents, slides, videoUrl: _videoUrl, slideUrl: _slideUrl, ...rest } = data;

  return {
    patch: { note, noteVersion, videos, documents, slides } as LegacyLessonContentPatch,
    rest: rest as Omit<T, LegacyContentKey>
  };
}

/**
 * The lesson text the deprecated single-note fields expose: for each locale, the content of every note block that
 * has it, joined in display order. Locales no note block has are left out.
 */
export function noteContentByLocale(
  blocks: { type: string; contents: LessonBlock['contents'] }[]
): Partial<Record<TLocale, string>> {
  const partsByLocale = new Map<TLocale, string[]>();
  for (const block of blocks) {
    if (block.type !== 'note') continue;

    for (const [locale, content] of Object.entries(block.contents) as [TLocale, string | null][]) {
      if (content === null) continue;

      partsByLocale.set(locale, [...(partsByLocale.get(locale) ?? []), content]);
    }
  }

  return Object.fromEntries(
    [...partsByLocale].map(([locale, parts]) => [locale, parts.filter((part) => part !== '').join('\n')])
  );
}

/**
 * Derives the deprecated lesson content fields (`note`, `videos`, `documents`, `slides`) from blocks,
 * for API responses that still expose them.
 */
export function noteBlocksVersion(blocks: Pick<LessonBlock, 'type' | 'version'>[]): number {
  return blocks.filter((block) => block.type === 'note').reduce((total, block) => total + block.version, 0);
}

export function blocksToLegacyContent(blocks: LessonBlock[], locale: TLocale = DEFAULT_LOCALE): LegacyLessonContent {
  const slides = blocks
    .filter((block) => block.type === 'slides')
    .map((block) => ({ ...(block.data as Omit<TLessonSlide, 'id'>), id: block.id }));

  return {
    note: noteContentByLocale(blocks)[locale] ?? null,
    noteVersion: noteBlocksVersion(blocks),
    videos: blocks
      .filter((block) => block.type === 'video')
      .map((block) => ({ ...(block.data as LessonVideo), watchEnforced: block.required })),
    documents: blocks.filter((block) => block.type === 'document').map((block) => block.data as LessonDocument),
    slides,
    slideUrl: slides[0]?.src ?? null,
    videoUrl: null
  };
}

/**
 * Overlays a lesson row with its blocks and the legacy fields derived from them.
 * @param options.enrich resolve presigned media URLs on the blocks and the derived fields.
 */
export async function attachBlocksToLesson<T extends { id: string }>(
  lesson: T,
  options: { enrich?: boolean } = {}
): Promise<T & LegacyLessonContent & { blocks: LessonBlock[] }> {
  const loaded = await loadLessonBlocks(lesson.id);
  const blocks = options.enrich ? await enrichBlocksMedia(loaded) : loaded;

  return { ...lesson, ...blocksToLegacyContent(blocks), blocks };
}

/**
 * Same as {@link attachBlocksToLesson} for many lessons, using one block query.
 */
export async function attachBlocksToLessons<T extends { id: string }>(
  lessons: T[]
): Promise<(T & LegacyLessonContent & { blocks: LessonBlock[] })[]> {
  const blocksByLesson = await loadBlocksForLessons(lessons.map((lesson) => lesson.id));

  return lessons.map((lesson) => {
    const blocks = blocksByLesson.get(lesson.id) ?? [];

    return { ...lesson, ...blocksToLegacyContent(blocks), blocks };
  });
}

interface LegacyItem {
  identity: string;
  data: Record<string, unknown>;
  required?: boolean;
}

function videoIdentity(video: { assetId?: string; key?: string; link?: string }): string {
  return video.assetId ?? video.key ?? video.link ?? '';
}

function toLegacyItems(type: TBlockType, patch: LegacyLessonContentPatch): LegacyItem[] | null {
  if (type === 'video' && patch.videos) {
    return patch.videos.map(({ watchEnforced, ...data }) => ({
      identity: videoIdentity(data),
      data,
      required: watchEnforced ?? false
    }));
  }

  if (type === 'document' && patch.documents) {
    return patch.documents.map((document) => ({ identity: document.assetId ?? document.key, data: { ...document } }));
  }

  if (type === 'slides' && patch.slides) {
    return patch.slides.map(({ id: _slideId, ...data }) => ({ identity: data.src, data }));
  }

  return null;
}

function existingIdentity(row: LessonBlockRow): string {
  const data = row.block.data;
  if (row.block.type === 'video') return videoIdentity(data as { assetId?: string; key?: string; link?: string });
  if (row.block.type === 'document') return String(data.assetId ?? data.key ?? '');

  return String(data.src ?? '');
}

async function replaceBlocksOfType(
  lessonId: string,
  organizationId: string,
  type: TBlockType,
  items: LegacyItem[],
  actorProfileId: string | null,
  tx: DbOrTxClient
): Promise<void> {
  const rows = (await listLessonBlockRows(lessonId, tx)).filter((row) => row.block.type === type);
  const available = [...rows];
  const matched: { row: LessonBlockRow; item: LegacyItem }[] = [];
  const created: LegacyItem[] = [];
  const submittedIsExisting: boolean[] = [];

  for (const item of items) {
    const index = available.findIndex((row) => existingIdentity(row) === item.identity);
    submittedIsExisting.push(index !== -1);
    if (index === -1) {
      created.push(item);
      continue;
    }

    matched.push({ row: available[index], item });
    available.splice(index, 1);
  }

  const orderedSlots = matched.map(({ row }) => row.placement.position).sort((left, right) => (left < right ? -1 : 1));
  for (const [index, { row, item }] of matched.entries()) {
    const data = parseBlockData(type, item.data);
    if (!data) {
      throw new AppError(`Invalid data for a ${type} block`, ErrorCodes.BLOCK_INVALID_DATA, 400);
    }

    if (!isSameJson(data, row.block.data)) {
      const updated = await updateBlockDataIfVersion(
        row.block.id,
        data as Record<string, unknown>,
        row.block.version,
        tx
      );
      if (!updated) {
        throw new AppError('This block was changed by someone else', ErrorCodes.BLOCK_VERSION_CONFLICT, 409);
      }
    }
    await updatePlacement(
      row.placement.id,
      { position: `~${index}`, ...(type === 'video' ? { required: item.required ?? false } : {}) },
      tx
    );
  }
  for (const [index, { row }] of matched.entries()) {
    await updatePlacement(row.placement.id, { position: orderedSlots[index] }, tx);
  }

  await deletePlacements(
    available.map((row) => row.placement.id),
    tx
  );
  await softDeleteBlocksWithoutPlacements(
    available.map((row) => row.block.id),
    tx
  );

  if (created.length > 0) {
    const ordered = await getPlacementPositions(lessonId, tx);
    const orderedPositions = ordered.map((entry) => entry.position);
    const positions = positionsForNewItems(submittedIsExisting, orderedSlots, orderedPositions);

    for (const [index, item] of created.entries()) {
      const data = parseBlockData(type, item.data);
      if (!data) {
        throw new AppError(`Invalid data for a ${type} block`, ErrorCodes.BLOCK_INVALID_DATA, 400);
      }

      const block = await createBlock(
        { organizationId, type, data: data as Record<string, unknown>, createdBy: actorProfileId },
        tx
      );
      await createPlacement(
        { lessonId, blockId: block.id, position: positions[index], required: item.required ?? false },
        tx
      );
    }
  }
}

interface LegacyContentAttribution {
  source?: TBlockChangeSource;
  clientName?: string | null;
  /** Version history kind for the text written. Defaults to `auto`. */
  versionIntent?: TLessonVersionIntent;
}

/** Bumps each block's version from the one it was read at; throws BLOCK_VERSION_CONFLICT (409) when any has changed. */
async function claimNoteBlocks(rows: LessonBlockRow[], tx: DbOrTxClient): Promise<void> {
  for (const row of rows) {
    const bumped = await bumpBlockVersionIfVersion(row.block.id, row.block.version, tx);
    if (!bumped) {
      throw new AppError('This block was changed by someone else', ErrorCodes.BLOCK_VERSION_CONFLICT, 409);
    }
  }
}

/**
 * Writes one locale of the lesson text that {@link noteContentByLocale} reads. Unchanged text is left alone, so a
 * client that writes back what it read keeps every note block. Changed text goes into the first note block, and the
 * lesson's other note blocks are folded into it, every locale in order. A `null` note removes the locale from every
 * note block and leaves the blocks where they are. Every note block written, folded or cleared must still be at the
 * version it was read at, or the write fails with BLOCK_VERSION_CONFLICT. When `expectedNoteVersion` is given, the
 * write also fails when the note blocks changed after the client read them, so a stale read cannot drop another
 * writer's text; without it, only writes racing inside the transaction are rejected.
 */
async function replaceLegacyNote(
  lessonId: string,
  organizationId: string,
  locale: TLocale,
  note: string | null,
  actorProfileId: string | null,
  attribution: LegacyContentAttribution,
  tx: DbOrTxClient,
  expectedNoteVersion?: number
): Promise<void> {
  const content = note === null ? null : (sanitizeOptionalHtml(note) ?? '');
  const noteRows = (await listLessonBlockRows(lessonId, tx)).filter((row) => row.block.type === 'note');
  const noteLocales = await listBlockLocales(
    noteRows.map((row) => row.block.id),
    tx
  );
  const contentsOf = (blockId: string) =>
    Object.fromEntries(
      noteLocales.filter((entry) => entry.blockId === blockId).map((entry) => [entry.locale, entry.content])
    );
  const currentByLocale = noteContentByLocale(
    noteRows.map((row) => ({ type: row.block.type, contents: contentsOf(row.block.id) }))
  );
  if (content?.trim() === currentByLocale[locale]?.trim()) return;

  const versionIntent = attribution.versionIntent ?? 'auto';
  const recordText = async (saved: { id: number; content: string | null }) =>
    recordBlockLocaleVersion({
      blockLocaleId: saved.id,
      content: saved.content,
      authorId: actorProfileId,
      intent: versionIntent,
      source: attribution.source,
      clientName: attribution.clientName,
      dbClient: tx
    });

  if (content === null) {
    const withLocale = noteRows.filter((row) => contentsOf(row.block.id)[locale] !== undefined);
    await claimNoteBlocks(withLocale, tx);
    for (const row of withLocale) {
      const blockId = (await isBlockPlacedOutsideLesson(row.block.id, lessonId, tx))
        ? await detachNoteBlock(row.block, row.placement.id, organizationId, actorProfileId, tx)
        : row.block.id;

      await recordText(await upsertBlockLocale({ blockId, locale, content: null }, tx));
    }

    return;
  }

  const [primaryRow, ...foldedRows] = noteRows;
  if (!primaryRow) {
    if (!content.trim()) return;

    const ordered = await getPlacementPositions(lessonId, tx);
    const lastPosition = ordered[ordered.length - 1]?.position ?? null;
    const [position] = positionsAfter(lastPosition, 1);
    const block = await createBlock({ organizationId, type: 'note', data: {}, createdBy: actorProfileId }, tx);
    await createPlacement({ lessonId, blockId: block.id, position }, tx);
    await recordText(await upsertBlockLocale({ blockId: block.id, locale, content }, tx));

    return;
  }

  if (expectedNoteVersion !== undefined) {
    const currentVersion = noteRows.reduce((total, row) => total + row.block.version, 0);
    if (currentVersion !== expectedNoteVersion) {
      throw new AppError('This block was changed by someone else', ErrorCodes.BLOCK_VERSION_CONFLICT, 409);
    }
  }

  let blockId = primaryRow.block.id;
  await claimNoteBlocks(noteRows, tx);

  if (foldedRows.length > 0) {
    if (await isBlockPlacedOutsideLesson(blockId, lessonId, tx)) {
      blockId = await detachNoteBlock(primaryRow.block, primaryRow.placement.id, organizationId, actorProfileId, tx);
    }

    const primaryContents = contentsOf(primaryRow.block.id);
    for (const [otherLocale, merged] of Object.entries(currentByLocale) as [TLocale, string][]) {
      if (otherLocale === locale || primaryContents[otherLocale] === merged) continue;

      await recordText(await upsertBlockLocale({ blockId, locale: otherLocale, content: merged }, tx));
    }

    await deletePlacements(
      foldedRows.map((row) => row.placement.id),
      tx
    );
    await softDeleteBlocksWithoutPlacements(
      foldedRows.map((row) => row.block.id),
      tx
    );
  }

  await recordText(await upsertBlockLocale({ blockId, locale, content }, tx));
}

/**
 * Copies a shared note block for one lesson and points that lesson's placement at the copy, so a lesson-local fold
 * cannot write into a block other lessons still show. Copies every locale as read, without recording new versions.
 */
async function detachNoteBlock(
  block: LessonBlockRow['block'],
  placementId: string,
  organizationId: string,
  actorProfileId: string | null,
  tx: DbOrTxClient
): Promise<string> {
  const copy = await createBlock(
    {
      organizationId,
      type: 'note',
      data: (block.data ?? {}) as Record<string, unknown>,
      createdBy: actorProfileId
    },
    tx
  );
  const locales = await listBlockLocales([block.id], tx);
  for (const entry of locales) {
    await upsertBlockLocale({ blockId: copy.id, locale: entry.locale, content: entry.content }, tx);
  }
  await repointPlacement(placementId, copy.id, tx);

  return copy.id;
}

/**
 * Applies writes that still use the deprecated `note`, `videos`, `documents` and `slides` fields by translating
 * them into block changes: matching items keep their block, new items become blocks, omitted items are removed.
 * @param options.locale the locale `patch.note` is written in. Defaults to `en`.
 * @returns true when the patch touched any block.
 */
export async function applyLegacyLessonContent(
  lessonId: string,
  patch: LegacyLessonContentPatch,
  options: { actorProfileId?: string | null; dbClient?: DbOrTxClient; locale?: TLocale } & LegacyContentAttribution = {}
): Promise<boolean> {
  const hasContent =
    patch.note !== undefined ||
    patch.videos !== undefined ||
    patch.documents !== undefined ||
    patch.slides !== undefined;
  if (!hasContent) return false;

  const actorProfileId = options.actorProfileId ?? null;
  const apply = async (tx: DbOrTxClient) => {
    const scope = await getLessonBlockScope(lessonId, tx);
    if (!scope) {
      throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
    }

    await ensureLessonRevisionBaseline(lessonId, tx);
    await lockLessonBlockPositions(lessonId, tx);

    for (const type of ['video', 'document', 'slides'] as const) {
      const items = toLegacyItems(type, patch);
      if (items) {
        await replaceBlocksOfType(lessonId, scope.organizationId, type, items, actorProfileId, tx);
      }
    }

    if (patch.note !== undefined) {
      await replaceLegacyNote(
        lessonId,
        scope.organizationId,
        options.locale ?? DEFAULT_LOCALE,
        patch.note,
        actorProfileId,
        options,
        tx,
        patch.noteVersion
      );
    }

    await syncLessonAssetUsages(lessonId, scope.organizationId, actorProfileId, tx);
    await recordLessonRevision({
      lessonId,
      authorId: actorProfileId,
      source: options.source ?? 'editor',
      clientName: options.clientName,
      changeSetId: null,
      dbClient: tx
    });
  };

  if (options.dbClient) {
    await apply(options.dbClient);
  } else {
    await db.transaction(apply);
  }

  return true;
}
