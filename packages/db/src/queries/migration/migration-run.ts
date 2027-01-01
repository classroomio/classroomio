import * as schema from '@db/schema';

import { and, asc, desc, eq, inArray, isNull, lt, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TMigrationLaunchStatus, TMigrationRun, TMigrationRunStatus, TNewMigrationRun } from '@db/types';
import { getPostgresError } from '@cio/utils/errors';
import { ErrorCodes } from '@cio/utils/constants';

import { OperationalQueryError } from '../query-errors';

/** Statuses during which a run holds its (organization, source system) slot. */
export const ACTIVE_MIGRATION_RUN_STATUSES: TMigrationRunStatus[] = ['ANALYZING', 'QUEUED', 'RUNNING'];
const CANCELLABLE_STATUSES: TMigrationRunStatus[] = ['ANALYZING', 'ANALYZED', 'QUEUED', 'RUNNING'];

export type TMigrationRunPatch = Partial<
  Omit<TNewMigrationRun, 'id' | 'organizationId' | 'createdByProfileId' | 'createdAt' | 'updatedAt'>
>;

/**
 * Logs only the error's name and code: query errors carry their parameters, which can hold student emails.
 */
export function logMigrationQueryFailure(query: string, error: unknown) {
  const code = getPostgresError(error)?.code;
  console.error(`${query} failed`, { name: error instanceof Error ? error.name : typeof error, code });
}

const runInOrganization = (organizationId: string, runId: string) =>
  and(eq(schema.migrationRun.organizationId, organizationId), eq(schema.migrationRun.id, runId));

/** Throws 409 when the organization already has an active run for the source, or the idempotency key is taken. */
export async function createMigrationRun(
  values: TNewMigrationRun,
  dbClient: DbOrTxClient = db
): Promise<TMigrationRun> {
  try {
    const [run] = await dbClient.insert(schema.migrationRun).values(values).returning();
    if (!run) throw new Error('No row returned');

    return run;
  } catch (error) {
    const constraint = getPostgresError(error)?.constraint;
    if (constraint === 'migration_run_org_source_active') {
      throw new OperationalQueryError(
        'A migration from this source is already running',
        ErrorCodes.MIGRATION_RUN_ACTIVE,
        409,
        'sourceSystem'
      );
    }
    if (constraint === 'migration_run_org_idempotency_key') {
      throw new OperationalQueryError(
        'This idempotency key was already used',
        ErrorCodes.IDEMPOTENCY_KEY_REUSED,
        409,
        'idempotencyKey'
      );
    }
    logMigrationQueryFailure('createMigrationRun', error);
    throw new Error('Failed to create migration run');
  }
}

export async function getMigrationRun(
  organizationId: string,
  runId: string,
  dbClient: DbOrTxClient = db
): Promise<TMigrationRun | null> {
  try {
    const [run] = await dbClient
      .select()
      .from(schema.migrationRun)
      .where(runInOrganization(organizationId, runId))
      .limit(1);

    return run ?? null;
  } catch (error) {
    logMigrationQueryFailure('getMigrationRun', error);
    throw new Error('Failed to get migration run');
  }
}

export async function getMigrationRunByIdempotencyKey(
  organizationId: string,
  idempotencyKey: string,
  dbClient: DbOrTxClient = db
): Promise<TMigrationRun | null> {
  try {
    const [run] = await dbClient
      .select()
      .from(schema.migrationRun)
      .where(
        and(
          eq(schema.migrationRun.organizationId, organizationId),
          eq(schema.migrationRun.idempotencyKey, idempotencyKey)
        )
      )
      .limit(1);

    return run ?? null;
  } catch (error) {
    logMigrationQueryFailure('getMigrationRunByIdempotencyKey', error);
    throw new Error('Failed to get migration run');
  }
}

export async function listMigrationRuns(
  organizationId: string,
  options: { limit: number; offset?: number },
  dbClient: DbOrTxClient = db
): Promise<TMigrationRun[]> {
  try {
    return await dbClient
      .select()
      .from(schema.migrationRun)
      .where(eq(schema.migrationRun.organizationId, organizationId))
      .orderBy(desc(schema.migrationRun.createdAt), desc(schema.migrationRun.id))
      .limit(options.limit)
      .offset(options.offset ?? 0);
  } catch (error) {
    logMigrationQueryFailure('listMigrationRuns', error);
    throw new Error('Failed to list migration runs');
  }
}

export async function countMigrationRuns(organizationId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.migrationRun)
      .where(eq(schema.migrationRun.organizationId, organizationId));

    return row?.total ?? 0;
  } catch (error) {
    logMigrationQueryFailure('countMigrationRuns', error);
    throw new Error('Failed to count migration runs');
  }
}

/**
 * Updates a run of the organization. Status and package-key guards make state transitions and package replacement
 * conditional; returns null when no row matched.
 */
export async function updateMigrationRun(
  organizationId: string,
  runId: string,
  patch: TMigrationRunPatch,
  guard: {
    from?: TMigrationRunStatus[];
    fromLaunch?: TMigrationLaunchStatus[];
    notCancelled?: boolean;
    expectedPackageStorageKey?: string;
  } = {},
  dbClient: DbOrTxClient = db
): Promise<TMigrationRun | null> {
  try {
    const [run] = await dbClient
      .update(schema.migrationRun)
      .set({ ...patch, updatedAt: sql`now()` })
      .where(
        and(
          runInOrganization(organizationId, runId),
          guard.from ? inArray(schema.migrationRun.status, guard.from) : undefined,
          guard.fromLaunch ? inArray(schema.migrationRun.launchStatus, guard.fromLaunch) : undefined,
          guard.notCancelled ? isNull(schema.migrationRun.cancelRequestedAt) : undefined,
          typeof guard.expectedPackageStorageKey === 'string'
            ? eq(schema.migrationRun.packageStorageKey, guard.expectedPackageStorageKey)
            : undefined
        )
      )
      .returning();

    return run ?? null;
  } catch (error) {
    const constraint = getPostgresError(error)?.constraint;
    if (constraint === 'migration_run_org_source_active') {
      throw new OperationalQueryError(
        'A migration from this source is already running',
        ErrorCodes.MIGRATION_RUN_ACTIVE,
        409,
        'sourceSystem'
      );
    }
    logMigrationQueryFailure('updateMigrationRun', error);
    throw new Error('Failed to update migration run');
  }
}

/**
 * Runs of every organization left in one of these run or launch statuses since before `staleBeforeIso`, oldest first;
 * for the maintenance sweep.
 */
export async function listStaleMigrationRuns(
  staleBeforeIso: string,
  statuses: { from: TMigrationRunStatus[] } | { fromLaunch: TMigrationLaunchStatus[] },
  dbClient: DbOrTxClient = db
): Promise<TMigrationRun[]> {
  try {
    return await dbClient
      .select()
      .from(schema.migrationRun)
      .where(
        and(
          'from' in statuses
            ? inArray(schema.migrationRun.status, statuses.from)
            : inArray(schema.migrationRun.launchStatus, statuses.fromLaunch),
          lt(schema.migrationRun.updatedAt, staleBeforeIso)
        )
      )
      .orderBy(asc(schema.migrationRun.updatedAt));
  } catch (error) {
    logMigrationQueryFailure('listStaleMigrationRuns', error);
    throw new Error('Failed to list stale migration runs');
  }
}

/** Marks an unfinished run for cancellation; analysis or the runner stops before its next step. Null when nothing matched. */
export async function requestMigrationRunCancel(
  organizationId: string,
  runId: string,
  dbClient: DbOrTxClient = db
): Promise<TMigrationRun | null> {
  try {
    const [run] = await dbClient
      .update(schema.migrationRun)
      .set({ cancelRequestedAt: sql`now()`, updatedAt: sql`now()` })
      .where(
        and(
          runInOrganization(organizationId, runId),
          inArray(schema.migrationRun.status, CANCELLABLE_STATUSES),
          isNull(schema.migrationRun.cancelRequestedAt)
        )
      )
      .returning();

    return run ?? null;
  } catch (error) {
    logMigrationQueryFailure('requestMigrationRunCancel', error);
    throw new Error('Failed to cancel migration run');
  }
}
