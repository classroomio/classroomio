import { and, asc, desc, eq, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { db, type DbOrTxClient } from '../../drizzle';
import * as schema from '../../schema';
import type {
  TKbPageSource,
  TKbSource,
  TKbSourceContainer,
  TKbSourceRun,
  TKbSourceRunItem,
  TNewKbPageSource,
  TNewKbSource
} from '../../types';

/** Every column except the encrypted tokens, safe to hand to a route. */
export const kbSourcePublicSelect = {
  id: schema.kbSource.id,
  organizationId: schema.kbSource.organizationId,
  provider: schema.kbSource.provider,
  accountName: schema.kbSource.accountName,
  accountUrl: schema.kbSource.accountUrl,
  status: schema.kbSource.status,
  schedule: schema.kbSource.schedule,
  skipRestricted: schema.kbSource.skipRestricted,
  flagLessons: schema.kbSource.flagLessons,
  lastSyncedAt: schema.kbSource.lastSyncedAt,
  nextSyncAt: schema.kbSource.nextSyncAt,
  lastError: schema.kbSource.lastError,
  createdBy: schema.kbSource.createdBy,
  createdAt: schema.kbSource.createdAt,
  updatedAt: schema.kbSource.updatedAt
};

export type KbSourcePublicRow = Omit<
  TKbSource,
  'accessTokenEncrypted' | 'refreshTokenEncrypted' | 'tokenExpiresAt' | 'externalAccountId'
>;

export async function createKbSource(values: TNewKbSource): Promise<TKbSource> {
  const [row] = await db.insert(schema.kbSource).values(values).returning();
  if (!row) throw new Error('Failed to create knowledge base source');

  return row;
}

/** Loads a source with its encrypted credentials. Only the sync engine and token refresh should call this. */
export async function getKbSourceWithCredentials(sourceId: string): Promise<TKbSource | null> {
  const [row] = await db.select().from(schema.kbSource).where(eq(schema.kbSource.id, sourceId)).limit(1);

  return row ?? null;
}

export async function getKbSourceForOrganization(
  organizationId: string,
  sourceId: string
): Promise<KbSourcePublicRow | null> {
  const [row] = await db
    .select(kbSourcePublicSelect)
    .from(schema.kbSource)
    .where(and(eq(schema.kbSource.id, sourceId), eq(schema.kbSource.organizationId, organizationId)))
    .limit(1);

  return row ?? null;
}

export async function listKbSourcesForOrganization(organizationId: string): Promise<KbSourcePublicRow[]> {
  return db
    .select(kbSourcePublicSelect)
    .from(schema.kbSource)
    .where(eq(schema.kbSource.organizationId, organizationId))
    .orderBy(asc(schema.kbSource.createdAt));
}

export async function updateKbSource(
  sourceId: string,
  values: Partial<
    Pick<
      TKbSource,
      | 'status'
      | 'schedule'
      | 'skipRestricted'
      | 'flagLessons'
      | 'lastSyncedAt'
      | 'nextSyncAt'
      | 'lastError'
      | 'accessTokenEncrypted'
      | 'refreshTokenEncrypted'
      | 'tokenExpiresAt'
    >
  >,
  dbClient: DbOrTxClient = db
): Promise<void> {
  await dbClient
    .update(schema.kbSource)
    .set({ ...values, updatedAt: new Date().toISOString() })
    .where(eq(schema.kbSource.id, sourceId));
}

/**
 * Deletes a source. Its containers, runs and page provenance cascade away, so every synced page stays and is detached.
 * @returns the number of pages that were detached.
 */
export async function deleteKbSource(organizationId: string, sourceId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [counted] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.kbPageSource)
      .where(and(eq(schema.kbPageSource.sourceId, sourceId), isNull(schema.kbPageSource.detachedAt)));
    await tx
      .delete(schema.kbSource)
      .where(and(eq(schema.kbSource.id, sourceId), eq(schema.kbSource.organizationId, organizationId)));

    return counted?.count ?? 0;
  });
}

/** Sources on a schedule whose next sync is due. */
export async function listDueKbSources(
  nowIso: string,
  limit = 50
): Promise<Pick<TKbSource, 'id' | 'organizationId'>[]> {
  return db
    .select({ id: schema.kbSource.id, organizationId: schema.kbSource.organizationId })
    .from(schema.kbSource)
    .where(
      and(
        ne(schema.kbSource.schedule, 'manual'),
        ne(schema.kbSource.status, 'connected'),
        lte(schema.kbSource.nextSyncAt, nowIso)
      )
    )
    .orderBy(asc(schema.kbSource.nextSyncAt))
    .limit(limit);
}

export async function listKbSourceContainers(sourceId: string): Promise<TKbSourceContainer[]> {
  return db
    .select()
    .from(schema.kbSourceContainer)
    .where(eq(schema.kbSourceContainer.sourceId, sourceId))
    .orderBy(asc(schema.kbSourceContainer.name));
}

export async function listKbSourceContainersForSources(sourceIds: string[]): Promise<TKbSourceContainer[]> {
  if (sourceIds.length === 0) return [];

  return db
    .select()
    .from(schema.kbSourceContainer)
    .where(inArray(schema.kbSourceContainer.sourceId, sourceIds))
    .orderBy(asc(schema.kbSourceContainer.name));
}

/** Inserts newly found containers and refreshes names and page counts, keeping each container's sync choice. */
export async function upsertKbSourceContainers(
  sourceId: string,
  rows: { externalId: string; name: string; externalUrl: string | null; pageCount: number }[]
): Promise<void> {
  if (rows.length === 0) return;

  await db
    .insert(schema.kbSourceContainer)
    .values(rows.map((row) => ({ ...row, sourceId })))
    .onConflictDoUpdate({
      target: [schema.kbSourceContainer.sourceId, schema.kbSourceContainer.externalId],
      set: {
        name: sql`excluded.name`,
        externalUrl: sql`excluded.external_url`,
        pageCount: sql`excluded.page_count`
      }
    });
}

export async function updateKbSourceContainerSelection(
  sourceId: string,
  selection: { externalId: string; isSynced: boolean; targetSpaceId: string | null }[]
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const item of selection) {
      await tx
        .update(schema.kbSourceContainer)
        .set({ isSynced: item.isSynced, targetSpaceId: item.targetSpaceId })
        .where(
          and(eq(schema.kbSourceContainer.sourceId, sourceId), eq(schema.kbSourceContainer.externalId, item.externalId))
        );
    }
  });
}

/**
 * Queues a run unless one is already queued or running for the source.
 * @returns the new run, or null when another run is active.
 */
export async function createKbSourceRun(values: {
  sourceId: string;
  kind: TKbSourceRun['kind'];
  trigger: TKbSourceRun['trigger'];
  triggeredBy: string | null;
}): Promise<TKbSourceRun | null> {
  const [row] = await db.insert(schema.kbSourceRun).values(values).onConflictDoNothing().returning();

  return row ?? null;
}

export async function getKbSourceRun(runId: string): Promise<TKbSourceRun | null> {
  const [row] = await db.select().from(schema.kbSourceRun).where(eq(schema.kbSourceRun.id, runId)).limit(1);

  return row ?? null;
}

export async function listActiveKbSourceRuns(sourceIds: string[]): Promise<TKbSourceRun[]> {
  if (sourceIds.length === 0) return [];

  return db
    .select()
    .from(schema.kbSourceRun)
    .where(
      and(inArray(schema.kbSourceRun.sourceId, sourceIds), inArray(schema.kbSourceRun.status, ['queued', 'running']))
    );
}

export async function updateKbSourceRun(
  runId: string,
  values: Partial<
    Pick<
      TKbSourceRun,
      | 'status'
      | 'pagesTotal'
      | 'pagesDone'
      | 'createdCount'
      | 'updatedCount'
      | 'removedCount'
      | 'skippedCount'
      | 'failedCount'
      | 'error'
      | 'startedAt'
      | 'finishedAt'
    >
  >
): Promise<void> {
  await db.update(schema.kbSourceRun).set(values).where(eq(schema.kbSourceRun.id, runId));
}

export async function listKbSourceRuns(sourceId: string, limit = 20): Promise<TKbSourceRun[]> {
  return db
    .select()
    .from(schema.kbSourceRun)
    .where(eq(schema.kbSourceRun.sourceId, sourceId))
    .orderBy(desc(schema.kbSourceRun.createdAt))
    .limit(limit);
}

export async function listKbSourceRunItems(runIds: string[]): Promise<TKbSourceRunItem[]> {
  if (runIds.length === 0) return [];

  return db
    .select()
    .from(schema.kbSourceRunItem)
    .where(inArray(schema.kbSourceRunItem.runId, runIds))
    .orderBy(asc(schema.kbSourceRunItem.createdAt));
}

export async function insertKbSourceRunItems(
  rows: Pick<TKbSourceRunItem, 'runId' | 'kbPageId' | 'externalId' | 'title' | 'action' | 'detail'>[]
): Promise<void> {
  if (rows.length === 0) return;

  await db.insert(schema.kbSourceRunItem).values(rows);
}

export type KbPageSourceWithPage = TKbPageSource & {
  kbPageDeletedAt: string | null;
  kbPageTitle: string;
  kbPageSortOrder: number;
  kbPageSpaceId: string | null;
};

export async function listKbPageSourcesForSource(sourceId: string): Promise<KbPageSourceWithPage[]> {
  return db
    .select({
      kbPageId: schema.kbPageSource.kbPageId,
      sourceId: schema.kbPageSource.sourceId,
      containerId: schema.kbPageSource.containerId,
      externalId: schema.kbPageSource.externalId,
      externalParentId: schema.kbPageSource.externalParentId,
      externalUrl: schema.kbPageSource.externalUrl,
      externalPath: schema.kbPageSource.externalPath,
      externalVersion: schema.kbPageSource.externalVersion,
      contentHash: schema.kbPageSource.contentHash,
      lastSyncedAt: schema.kbPageSource.lastSyncedAt,
      detachedAt: schema.kbPageSource.detachedAt,
      kbPageDeletedAt: schema.kbPage.deletedAt,
      kbPageTitle: schema.kbPage.title,
      kbPageSortOrder: schema.kbPage.sortOrder,
      kbPageSpaceId: schema.kbPage.spaceId
    })
    .from(schema.kbPageSource)
    .innerJoin(schema.kbPage, eq(schema.kbPage.id, schema.kbPageSource.kbPageId))
    .where(eq(schema.kbPageSource.sourceId, sourceId));
}

export async function upsertKbPageSource(values: TNewKbPageSource, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient
    .insert(schema.kbPageSource)
    .values(values)
    .onConflictDoUpdate({
      target: schema.kbPageSource.kbPageId,
      set: {
        containerId: values.containerId,
        externalParentId: values.externalParentId,
        externalUrl: values.externalUrl,
        externalPath: values.externalPath,
        externalVersion: values.externalVersion,
        contentHash: values.contentHash,
        lastSyncedAt: values.lastSyncedAt
      }
    });
}

/**
 * Detaches a synced page: it becomes editable and stops syncing. The provenance row is kept, marked detached,
 * so the next sync knows the page and does not import a second copy.
 * @returns false when the page was not synced.
 */
export async function detachKbPageSource(kbPageId: string): Promise<boolean> {
  const detached = await db
    .update(schema.kbPageSource)
    .set({ detachedAt: sql`timezone('utc'::text, now())` })
    .where(and(eq(schema.kbPageSource.kbPageId, kbPageId), isNull(schema.kbPageSource.detachedAt)))
    .returning({ kbPageId: schema.kbPageSource.kbPageId });

  return detached.length > 0;
}

/**
 * Locks a page's provenance row for the rest of the transaction so a detach or disconnect waits for the sync write.
 * @returns false when the page was detached or its source deleted, so the sync must not write it.
 */
export async function lockKbPageSourceForSync(kbPageId: string, dbClient: DbOrTxClient): Promise<boolean> {
  const [row] = await dbClient
    .select({ kbPageId: schema.kbPageSource.kbPageId })
    .from(schema.kbPageSource)
    .where(and(eq(schema.kbPageSource.kbPageId, kbPageId), isNull(schema.kbPageSource.detachedAt)))
    .for('update');

  return Boolean(row);
}

export type KbPageSyncedFrom = {
  sourceId: string;
  provider: TKbSource['provider'];
  accountName: string;
  externalUrl: string | null;
  externalPath: string;
  lastSyncedAt: string;
};

/** Where a page syncs from, or null for a page edited here. */
export async function getKbPageSyncedFrom(kbPageId: string): Promise<KbPageSyncedFrom | null> {
  const [row] = await db
    .select({
      sourceId: schema.kbPageSource.sourceId,
      provider: schema.kbSource.provider,
      accountName: schema.kbSource.accountName,
      externalUrl: schema.kbPageSource.externalUrl,
      externalPath: schema.kbPageSource.externalPath,
      lastSyncedAt: schema.kbPageSource.lastSyncedAt
    })
    .from(schema.kbPageSource)
    .innerJoin(schema.kbSource, eq(schema.kbSource.id, schema.kbPageSource.sourceId))
    .where(and(eq(schema.kbPageSource.kbPageId, kbPageId), isNull(schema.kbPageSource.detachedAt)))
    .limit(1);

  return row ?? null;
}

export async function isKbPageSynced(kbPageId: string): Promise<boolean> {
  const [row] = await db
    .select({ kbPageId: schema.kbPageSource.kbPageId })
    .from(schema.kbPageSource)
    .where(and(eq(schema.kbPageSource.kbPageId, kbPageId), isNull(schema.kbPageSource.detachedAt)))
    .limit(1);

  return Boolean(row);
}

/** Synced page counts per source, not counting pages in the trash. */
export async function countKbPagesBySource(sourceIds: string[]): Promise<Map<string, number>> {
  if (sourceIds.length === 0) return new Map();

  const rows = await db
    .select({ sourceId: schema.kbPageSource.sourceId, count: sql<number>`count(*)::int` })
    .from(schema.kbPageSource)
    .innerJoin(schema.kbPage, eq(schema.kbPage.id, schema.kbPageSource.kbPageId))
    .where(
      and(
        inArray(schema.kbPageSource.sourceId, sourceIds),
        isNull(schema.kbPageSource.detachedAt),
        isNull(schema.kbPage.deletedAt)
      )
    )
    .groupBy(schema.kbPageSource.sourceId);

  return new Map(rows.map((row) => [row.sourceId, row.count]));
}

/** Fails runs left queued or running past the cutoff (a crashed worker), so the source can run again. */
export async function failStaleKbSourceRuns(createdBeforeIso: string): Promise<string[]> {
  const rows = await db
    .update(schema.kbSourceRun)
    .set({ status: 'failed', error: 'The sync stopped before finishing', finishedAt: new Date().toISOString() })
    .where(
      and(
        inArray(schema.kbSourceRun.status, ['queued', 'running']),
        lte(schema.kbSourceRun.createdAt, createdBeforeIso)
      )
    )
    .returning({ sourceId: schema.kbSourceRun.sourceId });

  return rows.map((row) => row.sourceId);
}

export async function findKbSourceByAccount(
  organizationId: string,
  provider: TKbSource['provider'],
  externalAccountId: string
): Promise<KbSourcePublicRow | null> {
  const [row] = await db
    .select(kbSourcePublicSelect)
    .from(schema.kbSource)
    .where(
      and(
        eq(schema.kbSource.organizationId, organizationId),
        eq(schema.kbSource.provider, provider),
        eq(schema.kbSource.externalAccountId, externalAccountId)
      )
    )
    .limit(1);

  return row ?? null;
}
