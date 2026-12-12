import * as schema from '@db/schema';

import type { TSiteBlockItem } from '@db/types';
import { and, asc, eq, notInArray } from 'drizzle-orm';
import { db, type DbOrTxClient, type TxClient } from '@db/drizzle';

export async function listSiteBlockItems(pageId: string, dbClient: DbOrTxClient = db): Promise<TSiteBlockItem[]> {
  return dbClient
    .select()
    .from(schema.siteBlockItem)
    .where(eq(schema.siteBlockItem.pageId, pageId))
    .orderBy(asc(schema.siteBlockItem.blockId), asc(schema.siteBlockItem.position));
}

async function runReplaceSiteBlockItems(pageId: string, blockId: string, courseIds: string[], tx: DbOrTxClient) {
  await tx
    .delete(schema.siteBlockItem)
    .where(and(eq(schema.siteBlockItem.pageId, pageId), eq(schema.siteBlockItem.blockId, blockId)));

  if (courseIds.length === 0) return [];

  return tx
    .insert(schema.siteBlockItem)
    .values(courseIds.map((courseId, position) => ({ pageId, blockId, courseId, position })))
    .returning();
}

/**
 * Replaces a data block's hand-picked courses with `courseIds`, in order.
 */
export async function replaceSiteBlockItems(
  pageId: string,
  blockId: string,
  courseIds: string[],
  dbClient?: DbOrTxClient
): Promise<TSiteBlockItem[]> {
  if (dbClient) return runReplaceSiteBlockItems(pageId, blockId, courseIds, dbClient);

  return db.transaction((tx: TxClient) => runReplaceSiteBlockItems(pageId, blockId, courseIds, tx));
}

async function runReplaceSiteBlockPostItems(pageId: string, blockId: string, postIds: string[], tx: DbOrTxClient) {
  await tx
    .delete(schema.siteBlockItem)
    .where(and(eq(schema.siteBlockItem.pageId, pageId), eq(schema.siteBlockItem.blockId, blockId)));

  if (postIds.length === 0) return [];

  return tx
    .insert(schema.siteBlockItem)
    .values(postIds.map((postId, position) => ({ pageId, blockId, postId, position })))
    .returning();
}

/**
 * Replaces a Posts block's hand-picked posts with `postIds`, in order.
 */
export async function replaceSiteBlockPostItems(
  pageId: string,
  blockId: string,
  postIds: string[],
  dbClient?: DbOrTxClient
): Promise<TSiteBlockItem[]> {
  if (dbClient) return runReplaceSiteBlockPostItems(pageId, blockId, postIds, dbClient);

  return db.transaction((tx: TxClient) => runReplaceSiteBlockPostItems(pageId, blockId, postIds, tx));
}

/**
 * Deletes hand-picked rows of blocks that are no longer in the page.
 */
export async function deleteSiteBlockItemsExcept(
  pageId: string,
  keepBlockIds: string[],
  dbClient: DbOrTxClient = db
): Promise<void> {
  const condition =
    keepBlockIds.length === 0
      ? eq(schema.siteBlockItem.pageId, pageId)
      : and(eq(schema.siteBlockItem.pageId, pageId), notInArray(schema.siteBlockItem.blockId, keepBlockIds));

  await dbClient.delete(schema.siteBlockItem).where(condition);
}

/**
 * Copies every hand-picked row of one page onto another, for page duplication.
 */
export async function copySiteBlockItems(
  fromPageId: string,
  toPageId: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  const items = await listSiteBlockItems(fromPageId, dbClient);

  if (items.length === 0) return;

  await dbClient.insert(schema.siteBlockItem).values(
    items.map((item) => ({
      pageId: toPageId,
      blockId: item.blockId,
      courseId: item.courseId,
      postId: item.postId,
      position: item.position
    }))
  );
}
