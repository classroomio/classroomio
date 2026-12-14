import { randomUUID } from 'node:crypto';

import { isOrgOnPaidPlan } from '@cio/core/services/agent/usage';
import { storeMigrationPackage } from '@cio/core/services/migration/package-storage';
import { planMigration } from '@cio/core/services/migration/plan';
import { hashMigrationContent } from '@cio/core/services/migration/write-course';
import {
  countMigrationRuns,
  createMigrationRun,
  getMigrationRun,
  getMigrationRunByIdempotencyKey,
  listMigrationRuns,
  listMigrationSourceMaps,
  requestMigrationRunCancel,
  updateMigrationRun
} from '@cio/db/queries/migration';
import { OperationalQueryError } from '@cio/db/queries/query-errors';
import type { TMigrationRun } from '@cio/db/types';
import { enqueueMigrationLaunch, enqueueMigrationRun } from '@cio/jobs';
import type {
  TPublicApiCreateMigration,
  TPublicApiLaunchMigration,
  TPublicApiMigrationMappingsQuery,
  TPublicApiMigrationParam,
  TPublicApiMigrationsQuery
} from '@cio/utils/validation/public-api';

import { getRemainingStudentSeats } from '@api/services/organization/student-limit';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertAutomationActor, assertOrgAdmin, toPublicApiPagination } from './shared';

const CANCELLABLE_STATUSES = ['ANALYZING', 'ANALYZED', 'QUEUED', 'RUNNING'];
const LAUNCHABLE_STATUSES = ['SUCCEEDED', 'PARTIAL', 'CANCELLED'] as const;
const RELAUNCHABLE = ['NOT_LAUNCHED', 'SUCCEEDED', 'PARTIAL', 'FAILED'] as const;

function toAppError(error: unknown): unknown {
  if (error instanceof OperationalQueryError) {
    return new AppError(error.message, error.errorCode, error.statusCode, error.field);
  }

  return error;
}

function toSummary(run: TMigrationRun) {
  return {
    id: run.id,
    sourceSystem: run.sourceSystem,
    channel: run.channel,
    inputKind: run.inputKind,
    status: run.status,
    launchStatus: run.launchStatus,
    counts: run.counts,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    launchedAt: run.launchedAt,
    cancelRequestedAt: run.cancelRequestedAt
  };
}

function toDetail(run: TMigrationRun) {
  const { launch = null, ...report } = (run.report ?? {}) as Record<string, unknown> & { launch?: unknown };

  return {
    ...toSummary(run),
    idempotencyKey: run.idempotencyKey,
    plan: run.plan,
    report: run.report ? report : null,
    error: run.error,
    launch
  };
}

function replay(run: TMigrationRun, packageHash: string) {
  if (run.packageHash !== packageHash) {
    throw new AppError(
      'This idempotency key was already used with a different package',
      ErrorCodes.IDEMPOTENCY_KEY_REUSED,
      409,
      'idempotencyKey'
    );
  }

  return { created: false, migration: { migrationId: run.id, status: run.status } };
}

async function getOwnedRun(orgId: string, migrationId: string) {
  const run = await getMigrationRun(orgId, migrationId);
  if (!run) throw new AppError('Migration not found', ErrorCodes.NOT_FOUND, 404);

  return run;
}

async function planFor(orgId: string, payload: TPublicApiCreateMigration) {
  const [isPaidPlan, remainingSeats] = await Promise.all([isOrgOnPaidPlan(orgId), getRemainingStudentSeats(orgId)]);

  return planMigration({
    organizationId: orgId,
    sourceSystem: payload.package.source.system,
    isPaidPlan,
    remainingSeats,
    package: payload.package
  });
}

/**
 * Plans a package (dry run) or queues a run for it. Only org admins can migrate, since a run writes courses for the
 * whole organization and its launch enrolls students. The package is stored privately before the job is queued.
 */
export async function createMigrationService(
  orgId: string,
  actorId: string | null,
  channel: 'public_api' | 'mcp',
  payload: TPublicApiCreateMigration,
  headerKey: string | undefined
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);

  const bodyKey = payload.idempotencyKey;
  const idempotencyKey = bodyKey ?? headerKey?.trim() ?? undefined;
  if (bodyKey && headerKey && bodyKey !== headerKey.trim()) {
    throw new AppError(
      'The Idempotency-Key header and idempotencyKey differ',
      ErrorCodes.VALIDATION_ERROR,
      400,
      'idempotencyKey'
    );
  }

  if (payload.dryRun) return { dryRun: true as const, plan: await planFor(orgId, payload) };

  const packageHash = hashMigrationContent(payload.package);
  if (idempotencyKey) {
    const existing = await getMigrationRunByIdempotencyKey(orgId, idempotencyKey);
    if (existing) return { dryRun: false as const, ...replay(existing, packageHash) };
  }

  const plan = await planFor(orgId, payload);
  const runId = randomUUID();
  try {
    await createMigrationRun({
      id: runId,
      organizationId: orgId,
      createdByProfileId: actorId,
      channel,
      sourceSystem: payload.package.source.system,
      inputKind: 'package_json',
      status: 'QUEUED',
      idempotencyKey: idempotencyKey ?? null,
      packageHash,
      plan
    });
  } catch (error) {
    const appError = toAppError(error);
    if (idempotencyKey && appError instanceof AppError && appError.code === ErrorCodes.IDEMPOTENCY_KEY_REUSED) {
      const existing = await getMigrationRunByIdempotencyKey(orgId, idempotencyKey);
      if (existing) return { dryRun: false as const, ...replay(existing, packageHash) };
    }
    throw appError;
  }

  try {
    const packageStorageKey = await storeMigrationPackage(orgId, runId, payload.package);
    await updateMigrationRun(orgId, runId, { packageStorageKey }, { from: ['QUEUED'] });
    await enqueueMigrationRun({ organizationId: orgId, runId });
  } catch {
    await updateMigrationRun(
      orgId,
      runId,
      {
        status: 'FAILED',
        finishedAt: new Date().toISOString(),
        error: { code: 'START_FAILED', message: 'The run could not be started; post the package again with a new key' }
      },
      { from: ['QUEUED'] }
    );
    throw new AppError('The migration could not be started; try again', ErrorCodes.INTERNAL_ERROR, 503);
  }

  return { dryRun: false as const, created: true, migration: { migrationId: runId, status: 'QUEUED' as const } };
}

export async function listMigrationsService(orgId: string, actorId: string | null, query: TPublicApiMigrationsQuery) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);

  const [runs, total] = await Promise.all([
    listMigrationRuns(orgId, { limit: query.limit, offset: (query.page - 1) * query.limit }),
    countMigrationRuns(orgId)
  ]);

  return { items: runs.map(toSummary), pagination: toPublicApiPagination(query.page, query.limit, total) };
}

export async function getMigrationService(orgId: string, actorId: string | null, params: TPublicApiMigrationParam) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);

  return toDetail(await getOwnedRun(orgId, params.migrationId));
}

export async function listMigrationMappingsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiMigrationParam,
  query: TPublicApiMigrationMappingsQuery
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  const run = await getOwnedRun(orgId, params.migrationId);

  const { rows, total } = await listMigrationSourceMaps(orgId, {
    sourceSystem: run.sourceSystem,
    sourceKind: query.sourceKind,
    limit: query.limit,
    offset: (query.page - 1) * query.limit
  });

  return {
    items: rows.map((row) => ({
      sourceKind: row.sourceKind,
      sourceId: row.sourceId,
      targetKind: row.targetKind,
      targetId: row.targetId,
      lastRunId: row.lastRunId,
      updatedAt: row.updatedAt
    })),
    pagination: toPublicApiPagination(query.page, query.limit, total)
  };
}

export async function cancelMigrationService(orgId: string, actorId: string | null, params: TPublicApiMigrationParam) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  const run = await getOwnedRun(orgId, params.migrationId);

  const cancelled = await requestMigrationRunCancel(orgId, run.id);
  if (!cancelled) {
    const reason = CANCELLABLE_STATUSES.includes(run.status) ? 'is already being cancelled' : 'has already finished';
    throw new AppError(`This migration ${reason}`, ErrorCodes.CONFLICT, 409);
  }

  return toDetail(cancelled);
}

/**
 * Queues a launch of a finished run: publish the chosen courses, then enroll their staged students. One launch per run
 * at a time; a later launch, for example after adding seats, enrolls only the students still missing.
 */
export async function launchMigrationService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiMigrationParam,
  body: TPublicApiLaunchMigration
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  const run = await getOwnedRun(orgId, params.migrationId);

  if (!(LAUNCHABLE_STATUSES as readonly string[]).includes(run.status)) {
    throw new AppError('Only a finished migration can be launched', ErrorCodes.MIGRATION_NOT_LAUNCHABLE, 409);
  }

  const landed = ((run.report as { courses?: { sourceId: string; status: string }[] } | null)?.courses ?? [])
    .filter((course) => course.status === 'committed')
    .map((course) => course.sourceId);
  const courseSourceIds = body.courseSourceIds ? [...new Set(body.courseSourceIds)] : landed;
  if (courseSourceIds.some((sourceId) => !landed.includes(sourceId))) {
    throw new AppError(
      'Every course must be one this migration imported',
      ErrorCodes.VALIDATION_ERROR,
      400,
      'courseSourceIds'
    );
  }
  if (courseSourceIds.length === 0) {
    throw new AppError('This migration imported no courses to launch', ErrorCodes.MIGRATION_NOT_LAUNCHABLE, 409);
  }

  const launchId = randomUUID();
  const queued = await updateMigrationRun(
    orgId,
    run.id,
    {
      launchStatus: 'QUEUED',
      launchOptions: {
        launchId,
        launchedByProfileId: actorId,
        courseSourceIds,
        publish: body.publish,
        sendEmail: body.sendEmail,
        sendWebhooks: body.sendWebhooks
      }
    },
    { from: [...LAUNCHABLE_STATUSES], fromLaunch: [...RELAUNCHABLE] }
  );
  if (!queued) {
    throw new AppError('This migration is already being launched', ErrorCodes.MIGRATION_LAUNCH_ACTIVE, 409);
  }

  try {
    await enqueueMigrationLaunch({ organizationId: orgId, runId: run.id, launchId });
  } catch {
    await updateMigrationRun(orgId, run.id, { launchStatus: 'FAILED' }, { fromLaunch: ['QUEUED'] });
    throw new AppError('The launch could not be started; try again', ErrorCodes.INTERNAL_ERROR, 503);
  }

  return toDetail(queued);
}
