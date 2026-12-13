import * as schema from '@db/schema';

import { and, asc, eq, inArray, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TMigrationSourceKind, TMigrationSourceMap, TMigrationTargetKind } from '@db/types';

import { logMigrationQueryFailure } from './migration-run';

export type TMigrationSourceMapEntry = {
  sourceSystem: string;
  sourceKind: TMigrationSourceKind;
  sourceId: string;
  targetKind: TMigrationTargetKind;
  targetId: string;
  contentHash?: string | null;
  runId: string;
};

export async function getMigrationSourceMaps(
  organizationId: string,
  source: { sourceSystem: string; sourceKind: TMigrationSourceKind; sourceIds: string[] },
  dbClient: DbOrTxClient = db
): Promise<TMigrationSourceMap[]> {
  if (source.sourceIds.length === 0) return [];

  try {
    return await dbClient
      .select()
      .from(schema.migrationSourceMap)
      .where(
        and(
          eq(schema.migrationSourceMap.organizationId, organizationId),
          eq(schema.migrationSourceMap.sourceSystem, source.sourceSystem),
          eq(schema.migrationSourceMap.sourceKind, source.sourceKind),
          inArray(schema.migrationSourceMap.sourceId, source.sourceIds)
        )
      );
  } catch (error) {
    logMigrationQueryFailure('getMigrationSourceMaps', error);
    throw new Error('Failed to get migration source maps');
  }
}

export async function getMigrationSourceMapsByTarget(
  organizationId: string,
  target: { targetKind: TMigrationTargetKind; targetIds: string[] },
  dbClient: DbOrTxClient = db
): Promise<TMigrationSourceMap[]> {
  if (target.targetIds.length === 0) return [];

  try {
    return await dbClient
      .select()
      .from(schema.migrationSourceMap)
      .where(
        and(
          eq(schema.migrationSourceMap.organizationId, organizationId),
          eq(schema.migrationSourceMap.targetKind, target.targetKind),
          inArray(schema.migrationSourceMap.targetId, target.targetIds)
        )
      );
  } catch (error) {
    logMigrationQueryFailure('getMigrationSourceMapsByTarget', error);
    throw new Error('Failed to get migration source maps');
  }
}

/**
 * Records where a source item landed. Call it in the transaction that writes the target, so both commit together.
 * The run is re-checked against the organization in the same statement; a run from another organization fails and
 * nothing is written.
 */
export async function upsertMigrationSourceMap(
  organizationId: string,
  entry: TMigrationSourceMapEntry,
  dbClient: DbOrTxClient = db
): Promise<TMigrationSourceMap> {
  const runInOrganization = sql`(select ${schema.migrationRun.id} from ${schema.migrationRun}
    where ${schema.migrationRun.id} = ${entry.runId} and ${schema.migrationRun.organizationId} = ${organizationId})`;

  class RunNotInOrganization extends Error {}

  try {
    return await dbClient.transaction(async (tx) => {
      const [row] = await tx
        .insert(schema.migrationSourceMap)
        .values({
          organizationId,
          sourceSystem: entry.sourceSystem,
          sourceKind: entry.sourceKind,
          sourceId: entry.sourceId,
          targetKind: entry.targetKind,
          targetId: entry.targetId,
          contentHash: entry.contentHash ?? null,
          lastRunId: runInOrganization
        })
        .onConflictDoUpdate({
          target: [
            schema.migrationSourceMap.organizationId,
            schema.migrationSourceMap.sourceSystem,
            schema.migrationSourceMap.sourceKind,
            schema.migrationSourceMap.sourceId
          ],
          set: {
            targetKind: entry.targetKind,
            targetId: entry.targetId,
            contentHash: entry.contentHash ?? null,
            lastRunId: runInOrganization,
            updatedAt: sql`now()`
          }
        })
        .returning();
      if (!row || row.lastRunId !== entry.runId) throw new RunNotInOrganization();

      return row;
    });
  } catch (error) {
    if (error instanceof RunNotInOrganization) throw new Error('Migration run not found in this organization');
    logMigrationQueryFailure('upsertMigrationSourceMap', error);
    throw new Error('Failed to save migration source map');
  }
}

/** One page of the organization's map rows for a source system, optionally of one kind, with the total. */
export async function listMigrationSourceMaps(
  organizationId: string,
  filter: { sourceSystem: string; sourceKind?: TMigrationSourceKind; limit: number; offset: number },
  dbClient: DbOrTxClient = db
): Promise<{ rows: TMigrationSourceMap[]; total: number }> {
  const where = and(
    eq(schema.migrationSourceMap.organizationId, organizationId),
    eq(schema.migrationSourceMap.sourceSystem, filter.sourceSystem),
    filter.sourceKind ? eq(schema.migrationSourceMap.sourceKind, filter.sourceKind) : undefined
  );

  try {
    const rows = await dbClient
      .select()
      .from(schema.migrationSourceMap)
      .where(where)
      .orderBy(
        asc(schema.migrationSourceMap.sourceKind),
        asc(schema.migrationSourceMap.sourceId),
        asc(schema.migrationSourceMap.id)
      )
      .limit(filter.limit)
      .offset(filter.offset);
    const [count] = await dbClient
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.migrationSourceMap)
      .where(where);

    return { rows, total: count?.total ?? 0 };
  } catch (error) {
    logMigrationQueryFailure('listMigrationSourceMaps', error);
    throw new Error('Failed to list migration mappings');
  }
}
