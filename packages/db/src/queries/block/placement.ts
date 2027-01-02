import * as schema from '@db/schema';

import type { TBlockPlacement, TNewBlockPlacement } from '@db/types';
import { and, db, desc, eq, inArray, isNull, sql } from '@db/drizzle';
import type { DbOrTxClient } from '@db/drizzle';

import type { LessonBlockRow } from './block';

const positionOrder = () => sql`${schema.blockPlacement.position} COLLATE "C"`;

/**
 * The list a placement belongs to: a lesson or a kb page. A placement row sets exactly one of them.
 */
export type TBlockOwnerRef = { lessonId: string } | { kbPageId: string };

function ownerCondition(owner: TBlockOwnerRef) {
  return 'lessonId' in owner
    ? eq(schema.blockPlacement.lessonId, owner.lessonId)
    : eq(schema.blockPlacement.kbPageId, owner.kbPageId);
}

function ownerLabel(owner: TBlockOwnerRef) {
  return 'lessonId' in owner ? `lesson "${owner.lessonId}"` : `kb page "${owner.kbPageId}"`;
}

export async function listOwnerBlockRows(
  owner: TBlockOwnerRef,
  dbClient: DbOrTxClient = db
): Promise<LessonBlockRow[]> {
  try {
    return await dbClient
      .select({ placement: schema.blockPlacement, block: schema.block })
      .from(schema.blockPlacement)
      .innerJoin(schema.block, eq(schema.block.id, schema.blockPlacement.blockId))
      .where(ownerCondition(owner))
      .orderBy(positionOrder());
  } catch (error) {
    console.error('listOwnerBlockRows error:', error);
    throw new Error(
      `Failed to list blocks for ${ownerLabel(owner)}: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function listLessonBlockRows(lessonId: string, dbClient: DbOrTxClient = db): Promise<LessonBlockRow[]> {
  return listOwnerBlockRows({ lessonId }, dbClient);
}

export async function listBlockRowsForLessons(
  lessonIds: string[],
  dbClient: DbOrTxClient = db
): Promise<(LessonBlockRow & { lessonId: string })[]> {
  if (lessonIds.length === 0) return [];

  try {
    const rows = await dbClient
      .select({ placement: schema.blockPlacement, block: schema.block })
      .from(schema.blockPlacement)
      .innerJoin(schema.block, eq(schema.block.id, schema.blockPlacement.blockId))
      .where(inArray(schema.blockPlacement.lessonId, lessonIds))
      .orderBy(schema.blockPlacement.lessonId, positionOrder());

    return rows.map((row) => ({ ...row, lessonId: row.placement.lessonId ?? '' }));
  } catch (error) {
    console.error('listBlockRowsForLessons error:', error);
    throw new Error(`Failed to list blocks for lessons: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getPlacementWithBlock(
  placementId: string,
  dbClient: DbOrTxClient = db
): Promise<LessonBlockRow | null> {
  try {
    const [row] = await dbClient
      .select({ placement: schema.blockPlacement, block: schema.block })
      .from(schema.blockPlacement)
      .innerJoin(schema.block, eq(schema.block.id, schema.blockPlacement.blockId))
      .where(eq(schema.blockPlacement.id, placementId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getPlacementWithBlock error:', error);
    throw new Error(
      `Failed to get placement "${placementId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getOwnerBlockRow(
  owner: TBlockOwnerRef,
  blockId: string,
  dbClient: DbOrTxClient = db
): Promise<LessonBlockRow | null> {
  try {
    const [row] = await dbClient
      .select({ placement: schema.blockPlacement, block: schema.block })
      .from(schema.blockPlacement)
      .innerJoin(schema.block, eq(schema.block.id, schema.blockPlacement.blockId))
      .where(and(ownerCondition(owner), eq(schema.blockPlacement.blockId, blockId)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getOwnerBlockRow error:', error);
    throw new Error(`Failed to get block: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getLessonBlockRow(
  lessonId: string,
  blockId: string,
  dbClient: DbOrTxClient = db
): Promise<LessonBlockRow | null> {
  return getOwnerBlockRow({ lessonId }, blockId, dbClient);
}

/**
 * Serializes position bookkeeping for one block list inside the surrounding transaction, so two
 * concurrent inserts or moves cannot pick the same neighbouring keys.
 */
export async function lockOwnerBlockPositions(owner: TBlockOwnerRef, dbClient: DbOrTxClient = db) {
  const lockKey =
    'lessonId' in owner ? `lesson_block_positions:${owner.lessonId}` : `kb_page_block_positions:${owner.kbPageId}`;

  try {
    await dbClient.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey}))`);
  } catch (error) {
    console.error('lockOwnerBlockPositions error:', error);
    throw new Error(`Failed to lock block positions: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function lockLessonBlockPositions(lessonId: string, dbClient: DbOrTxClient = db) {
  await lockOwnerBlockPositions({ lessonId }, dbClient);
}

export async function getOwnerPlacementPositions(
  owner: TBlockOwnerRef,
  dbClient: DbOrTxClient = db
): Promise<{ id: string; position: string }[]> {
  try {
    return await dbClient
      .select({ id: schema.blockPlacement.id, position: schema.blockPlacement.position })
      .from(schema.blockPlacement)
      .where(ownerCondition(owner))
      .orderBy(positionOrder());
  } catch (error) {
    console.error('getOwnerPlacementPositions error:', error);
    throw new Error(`Failed to get block positions: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getPlacementPositions(
  lessonId: string,
  dbClient: DbOrTxClient = db
): Promise<{ id: string; position: string }[]> {
  return getOwnerPlacementPositions({ lessonId }, dbClient);
}

export async function createPlacement(
  values: TNewBlockPlacement,
  dbClient: DbOrTxClient = db
): Promise<TBlockPlacement> {
  try {
    const [placement] = await dbClient.insert(schema.blockPlacement).values(values).returning();
    if (!placement) {
      throw new Error('Insert returned no row');
    }

    return placement;
  } catch (error) {
    console.error('createPlacement error:', error);
    throw new Error(`Failed to create placement: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function updatePlacement(
  placementId: string,
  values: Partial<Pick<TBlockPlacement, 'position' | 'required' | 'watchThreshold'>>,
  dbClient: DbOrTxClient = db
): Promise<TBlockPlacement | null> {
  try {
    const [placement] = await dbClient
      .update(schema.blockPlacement)
      .set(values)
      .where(eq(schema.blockPlacement.id, placementId))
      .returning();

    return placement ?? null;
  } catch (error) {
    console.error('updatePlacement error:', error);
    throw new Error(
      `Failed to update placement "${placementId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function deletePlacements(placementIds: string[], dbClient: DbOrTxClient = db) {
  if (placementIds.length === 0) return [];

  try {
    return await dbClient
      .delete(schema.blockPlacement)
      .where(inArray(schema.blockPlacement.id, placementIds))
      .returning();
  } catch (error) {
    console.error('deletePlacements error:', error);
    throw new Error(`Failed to delete placements: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function repointPlacement(
  placementId: string,
  blockId: string,
  dbClient: DbOrTxClient = db
): Promise<TBlockPlacement | null> {
  try {
    const [placement] = await dbClient
      .update(schema.blockPlacement)
      .set({ blockId })
      .where(eq(schema.blockPlacement.id, placementId))
      .returning();

    return placement ?? null;
  } catch (error) {
    console.error('repointPlacement error:', error);
    throw new Error(`Failed to repoint placement: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface LessonBlockScope {
  organizationId: string;
  courseId: string;
}

export async function getLessonBlockScope(
  lessonId: string,
  dbClient: DbOrTxClient = db
): Promise<LessonBlockScope | null> {
  try {
    const [row] = await dbClient
      .select({ organizationId: schema.group.organizationId, courseId: schema.course.id })
      .from(schema.lesson)
      .innerJoin(schema.course, eq(schema.course.id, schema.lesson.courseId))
      .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .where(eq(schema.lesson.id, lessonId))
      .limit(1);

    return row?.organizationId ? { organizationId: row.organizationId, courseId: row.courseId } : null;
  } catch (error) {
    console.error('getLessonBlockScope error:', error);
    throw new Error(
      `Failed to resolve scope for lesson "${lessonId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Stamps `updated_at` on lessons whose content just changed, so template sync sees the edit.
 */
export async function touchLessonsUpdatedAt(lessonIds: string[], dbClient: DbOrTxClient = db) {
  if (lessonIds.length === 0) return;

  try {
    await dbClient
      .update(schema.lesson)
      .set({ updatedAt: new Date().toISOString() })
      .where(inArray(schema.lesson.id, lessonIds));
  } catch (error) {
    console.error('touchLessonsUpdatedAt error:', error);
    throw new Error(`Failed to update lessons: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getKbPageBlockScope(
  kbPageId: string,
  dbClient: DbOrTxClient = db
): Promise<{ organizationId: string } | null> {
  try {
    const [row] = await dbClient
      .select({ organizationId: schema.kbPage.organizationId })
      .from(schema.kbPage)
      .where(and(eq(schema.kbPage.id, kbPageId), isNull(schema.kbPage.deletedAt)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getKbPageBlockScope error:', error);
    throw new Error(
      `Failed to resolve scope for kb page "${kbPageId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Stores the search text of a kb page, derived from its blocks, and stamps `updated_at`. Returns the text it
 * replaced, so callers can record the change.
 */
export async function updateKbPageBlockText(
  kbPageId: string,
  text: { content: string; plainText: string; updatedBy: string | null },
  dbClient: DbOrTxClient = db
): Promise<{ previousContent: string | null }> {
  try {
    const [previous] = await dbClient
      .select({ content: schema.kbPage.content })
      .from(schema.kbPage)
      .where(eq(schema.kbPage.id, kbPageId))
      .for('update');

    await dbClient
      .update(schema.kbPage)
      .set({
        content: text.content,
        plainText: text.plainText,
        updatedAt: new Date().toISOString(),
        ...(text.updatedBy ? { updatedBy: text.updatedBy } : {})
      })
      .where(eq(schema.kbPage.id, kbPageId));

    return { previousContent: previous?.content ?? null };
  } catch (error) {
    console.error('updateKbPageBlockText error:', error);
    throw new Error(`Failed to update kb page text: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Block edits by one person within this many minutes of their last one extend the same version. */
export const KB_PAGE_BLOCK_VERSION_MERGE_MINUTES = 10;

/**
 * Records a block edit in a kb page's version history. A follow-up edit by the same person within
 * `KB_PAGE_BLOCK_VERSION_MERGE_MINUTES` extends their last block version instead of adding one, so autosave
 * does not flood the history.
 */
export async function recordKbPageBlockTextVersion(
  kbPageId: string,
  change: { oldContent: string | null; newContent: string; changedBy: string },
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    const mergeSince = sql`timezone('utc'::text, now()) - make_interval(mins => ${KB_PAGE_BLOCK_VERSION_MERGE_MINUTES})`;
    const [latest] = await dbClient
      .select({
        id: schema.kbPageVersion.id,
        changedBy: schema.kbPageVersion.changedBy,
        changeSource: schema.kbPageVersion.changeSource,
        isRecent: sql<boolean>`${schema.kbPageVersion.timestamp} > ${mergeSince}`
      })
      .from(schema.kbPageVersion)
      .where(eq(schema.kbPageVersion.kbPageId, kbPageId))
      .orderBy(desc(schema.kbPageVersion.timestamp), desc(schema.kbPageVersion.id))
      .limit(1);

    const canMerge =
      latest && latest.changeSource === 'blocks' && latest.changedBy === change.changedBy && latest.isRecent;

    if (canMerge) {
      await dbClient
        .update(schema.kbPageVersion)
        .set({ newContent: change.newContent, timestamp: sql`timezone('utc'::text, now())` })
        .where(eq(schema.kbPageVersion.id, latest.id));
      return;
    }

    await dbClient.insert(schema.kbPageVersion).values({
      kbPageId,
      oldContent: change.oldContent,
      newContent: change.newContent,
      changedBy: change.changedBy,
      changeSource: 'blocks'
    });
  } catch (error) {
    console.error('recordKbPageBlockTextVersion error:', error);
    throw new Error('Failed to record kb page version');
  }
}
