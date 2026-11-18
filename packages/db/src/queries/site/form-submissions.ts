import * as schema from '@db/schema';

import type { TNewSiteFormSubmission, TSiteFormSubmission } from '@db/types';
import { and, count, desc, eq } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

export type TListSiteFormSubmissionsOptions = {
  pageId?: string;
  blockId?: string;
  limit: number;
  offset: number;
};

export async function insertFormSubmission(
  input: Pick<TNewSiteFormSubmission, 'siteId' | 'pageId' | 'blockId' | 'fields' | 'contactId'>,
  dbClient: DbOrTxClient = db
): Promise<TSiteFormSubmission> {
  const [submission] = await dbClient.insert(schema.siteFormSubmission).values(input).returning();

  return submission;
}

export async function listFormSubmissions(
  siteId: string,
  options: TListSiteFormSubmissionsOptions,
  dbClient: DbOrTxClient = db
): Promise<{ items: TSiteFormSubmission[]; total: number }> {
  const conditions = [eq(schema.siteFormSubmission.siteId, siteId)];

  if (options.pageId) conditions.push(eq(schema.siteFormSubmission.pageId, options.pageId));
  if (options.blockId) conditions.push(eq(schema.siteFormSubmission.blockId, options.blockId));

  const where = and(...conditions);

  const [items, [totalRow]] = await Promise.all([
    dbClient
      .select()
      .from(schema.siteFormSubmission)
      .where(where)
      .orderBy(desc(schema.siteFormSubmission.createdAt))
      .limit(options.limit)
      .offset(options.offset),
    dbClient.select({ total: count() }).from(schema.siteFormSubmission).where(where)
  ]);

  return { items, total: totalRow?.total ?? 0 };
}
