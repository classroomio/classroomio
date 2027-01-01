import { randomUUID } from 'node:crypto';

import { getStorageConfig } from '@cio/core/config/storage';
import { getUploadLimits } from '@cio/core/config/upload-limits';
import { isOrgOnPaidPlan } from '@cio/core/services/agent/usage';
import {
  migrationUploadKey,
  readMigrationPackage,
  storeMigrationPackage
} from '@cio/core/services/migration/package-storage';
import { planMigration } from '@cio/core/services/migration/plan';
import { hashMigrationContent } from '@cio/core/services/migration/write-course';
import { deleteFromS3, generateUploadPresignedUrl, headS3ObjectSize } from '@cio/core/utils/s3';
import { db } from '@cio/db/drizzle';
import {
  claimMigrationUploads,
  countMigrationRuns,
  createMigrationRun,
  createMigrationUpload,
  getMigrationRun,
  getMigrationRunByIdempotencyKey,
  getMigrationUploads,
  listMigrationRunUploads,
  listMigrationRuns,
  listMigrationSourceMaps,
  requestMigrationRunCancel,
  updateMigrationRun
} from '@cio/db/queries/migration';
import { OperationalQueryError } from '@cio/db/queries/query-errors';
import type { TMigrationRun, TMigrationUpload } from '@cio/db/types';
import { enqueueMigrationAnalysis, enqueueMigrationLaunch, enqueueMigrationRun } from '@cio/jobs';
import { ZMigrationConvertedPackage, type TMigrationConvertedPackage } from '@cio/utils/validation/migration';
import type {
  TPublicApiAddMigrationStudents,
  TPublicApiCreateMigration,
  TPublicApiCreateMigrationUpload,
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
const UPLOAD_CONTENT_TYPE = 'application/octet-stream';
/** A run of uploaded files holds this source system until analysis reads the real one from a package. */
const UPLOAD_SOURCE_SYSTEM = 'upload';

function assertUploadSize(size: number, field: string) {
  const { migrationBytes, migrationMb } = getUploadLimits();
  if (size > migrationBytes) {
    throw new AppError(
      `The file is over ${migrationMb} MB; export fewer courses at a time and upload each file`,
      ErrorCodes.PAYLOAD_TOO_LARGE,
      413,
      field
    );
  }
}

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

function toFile(upload: TMigrationUpload) {
  return {
    uploadId: upload.id,
    fileName: upload.fileName,
    byteSize: upload.byteSize,
    status: upload.status,
    format: upload.format,
    sourceSystem: upload.sourceSystem,
    courseCount: upload.courseCount,
    error: upload.error
  };
}

async function toDetail(run: TMigrationRun) {
  const { launch = null, ...report } = (run.report ?? {}) as Record<string, unknown> & { launch?: unknown };
  const files = await listMigrationRunUploads(run.organizationId, run.id);

  return {
    ...toSummary(run),
    idempotencyKey: run.idempotencyKey,
    plan: run.plan,
    report: run.report ? report : null,
    error: run.error,
    files: files.map(toFile),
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

async function planFor(orgId: string, pkg: TMigrationConvertedPackage) {
  const [isPaidPlan, remainingSeats] = await Promise.all([isOrgOnPaidPlan(orgId), getRemainingStudentSeats(orgId)]);

  return planMigration({
    organizationId: orgId,
    sourceSystem: pkg.source.system,
    isPaidPlan,
    remainingSeats,
    package: pkg
  });
}

async function removeStoredPackage(key: string) {
  const result = await deleteFromS3({ Bucket: getStorageConfig().bucketDocuments, Key: key });
  if (!result.success) console.error('Failed to remove a migration package:', result.error);
}

/** Reserves a presigned upload for a migration file. The file is only read later, by the analysis job. */
export async function createMigrationUploadService(
  orgId: string,
  actorId: string | null,
  body: TPublicApiCreateMigrationUpload
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  assertUploadSize(body.fileSize, 'fileSize');

  const uploadId = randomUUID();
  await createMigrationUpload({
    id: uploadId,
    organizationId: orgId,
    fileName: body.fileName,
    byteSize: body.fileSize
  });
  const uploadUrl = await generateUploadPresignedUrl(
    migrationUploadKey(orgId, uploadId),
    getStorageConfig().bucketDocuments,
    UPLOAD_CONTENT_TYPE,
    body.fileSize
  );

  return { uploadId, uploadUrl };
}

async function insertRun(
  orgId: string,
  idempotencyKey: string | undefined,
  packageHash: string,
  values: Omit<Parameters<typeof createMigrationRun>[0], 'organizationId' | 'idempotencyKey' | 'packageHash'> & {
    id: string;
  },
  uploadIds: string[] = []
) {
  try {
    await db.transaction(async (tx) => {
      await createMigrationRun(
        { ...values, organizationId: orgId, idempotencyKey: idempotencyKey ?? null, packageHash },
        tx
      );
      if (uploadIds.length) await claimMigrationUploads(orgId, values.id, uploadIds, tx);
    });
    return null;
  } catch (error) {
    const appError = toAppError(error);
    if (idempotencyKey && appError instanceof AppError && appError.code === ErrorCodes.IDEMPOTENCY_KEY_REUSED) {
      const existing = await getMigrationRunByIdempotencyKey(orgId, idempotencyKey);
      if (existing) return replay(existing, packageHash);
    }
    throw appError;
  }
}

/** Creates an ANALYZING run for uploaded files of the organization, in order, and queues their analysis. */
async function createFromUploads(
  orgId: string,
  actorId: string,
  channel: 'dashboard' | 'public_api' | 'mcp',
  uploadIds: string[],
  idempotencyKey: string | undefined
) {
  const packageHash = hashMigrationContent({ uploadIds });
  if (idempotencyKey) {
    const existing = await getMigrationRunByIdempotencyKey(orgId, idempotencyKey);
    if (existing) return replay(existing, packageHash);
  }

  const { migrationFiles, migrationRunBytes, migrationRunMb } = getUploadLimits();
  if (uploadIds.length > migrationFiles) {
    throw new AppError(
      `A migration can have at most ${migrationFiles} files; split them into several migrations`,
      ErrorCodes.VALIDATION_ERROR,
      400,
      'uploadIds'
    );
  }

  const uploads = new Map((await getMigrationUploads(orgId, uploadIds)).map((upload) => [upload.id, upload]));
  for (const id of uploadIds) {
    const upload = uploads.get(id);
    if (!upload) throw new AppError(`No uploaded file with id ${id}`, ErrorCodes.NOT_FOUND, 404, 'uploadIds');
    if (upload.runId) {
      throw new AppError(
        `${upload.fileName} was already used by another migration; upload it again`,
        ErrorCodes.CONFLICT,
        409,
        'uploadIds'
      );
    }
  }
  const sizes = await Promise.all(
    uploadIds.map((id) => headS3ObjectSize(getStorageConfig().bucketDocuments, migrationUploadKey(orgId, id)))
  );
  sizes.forEach((size, index) => {
    if (size === null) {
      const { fileName } = uploads.get(uploadIds[index]!)!;
      throw new AppError(`${fileName} has not been uploaded yet`, ErrorCodes.NOT_FOUND, 404, 'uploadIds');
    }
    assertUploadSize(size, 'uploadIds');
  });
  if (sizes.reduce<number>((total, size) => total + size!, 0) > migrationRunBytes) {
    throw new AppError(
      `The files add up to more than ${migrationRunMb} MB; split them into several migrations`,
      ErrorCodes.PAYLOAD_TOO_LARGE,
      413,
      'uploadIds'
    );
  }

  const runId = randomUUID();
  const replayed = await insertRun(
    orgId,
    idempotencyKey,
    packageHash,
    {
      id: runId,
      createdByProfileId: actorId,
      channel,
      sourceSystem: UPLOAD_SOURCE_SYSTEM,
      inputKind: 'package_file',
      status: 'ANALYZING'
    },
    uploadIds
  ).catch((error) => {
    if (error instanceof AppError && error.code === ErrorCodes.MIGRATION_RUN_ACTIVE) {
      throw new AppError(
        'Other uploaded files are still being analyzed; try again once they finish',
        ErrorCodes.MIGRATION_RUN_ACTIVE,
        409,
        'uploadIds'
      );
    }
    throw error;
  });
  if (replayed) return replayed;

  try {
    await enqueueMigrationAnalysis({ organizationId: orgId, runId });
  } catch {
    await updateMigrationRun(
      orgId,
      runId,
      {
        status: 'FAILED',
        finishedAt: new Date().toISOString(),
        error: { code: 'START_FAILED', message: 'The files could not be analyzed; upload them again' }
      },
      { from: ['ANALYZING'] }
    );
    throw new AppError('The migration could not be started; upload the files again', ErrorCodes.INTERNAL_ERROR, 503);
  }

  return { created: true, migration: { migrationId: runId, status: 'ANALYZING' as const } };
}

/**
 * Plans a package (dry run) or queues a run for it. Only org admins can migrate, since a run writes courses for the
 * whole organization and its launch enrolls students. The package is stored privately before the job is queued.
 */
export async function createMigrationService(
  orgId: string,
  actorId: string | null,
  channel: 'dashboard' | 'public_api' | 'mcp',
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

  if (payload.uploadIds) {
    return {
      dryRun: false as const,
      ...(await createFromUploads(orgId, actorId, channel, payload.uploadIds, idempotencyKey))
    };
  }

  const pkg = payload.package!;
  if (payload.dryRun) return { dryRun: true as const, plan: await planFor(orgId, pkg) };

  const packageHash = hashMigrationContent(pkg);
  if (idempotencyKey) {
    const existing = await getMigrationRunByIdempotencyKey(orgId, idempotencyKey);
    if (existing) return { dryRun: false as const, ...replay(existing, packageHash) };
  }

  const plan = await planFor(orgId, pkg);
  const runId = randomUUID();
  const replayed = await insertRun(orgId, idempotencyKey, packageHash, {
    id: runId,
    createdByProfileId: actorId,
    channel,
    sourceSystem: pkg.source.system,
    inputKind: 'package_json',
    status: 'QUEUED',
    plan
  });
  if (replayed) return { dryRun: false as const, ...replayed };

  try {
    const packageStorageKey = await storeMigrationPackage(orgId, runId, pkg);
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
  if (cancelled.status === 'ANALYZED') {
    const ended = await updateMigrationRun(
      orgId,
      run.id,
      { status: 'CANCELLED', finishedAt: new Date().toISOString() },
      { from: ['ANALYZED'] }
    );
    if (ended) return toDetail(ended);
  }

  return toDetail(cancelled);
}

/** Starts an analyzed upload: the run is queued with the package the analysis stored. */
export async function startMigrationService(orgId: string, actorId: string | null, params: TPublicApiMigrationParam) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  const run = await getOwnedRun(orgId, params.migrationId);
  if (run.cancelRequestedAt) {
    throw new AppError('Only an analyzed migration can be started', ErrorCodes.CONFLICT, 409);
  }
  let queued: TMigrationRun | null;
  try {
    queued = await updateMigrationRun(orgId, run.id, { status: 'QUEUED' }, { from: ['ANALYZED'] });
  } catch (error) {
    throw toAppError(error);
  }
  if (!queued) throw new AppError('Only an analyzed migration can be started', ErrorCodes.CONFLICT, 409);

  try {
    await enqueueMigrationRun({ organizationId: orgId, runId: run.id });
  } catch {
    await updateMigrationRun(
      orgId,
      run.id,
      {
        status: 'FAILED',
        finishedAt: new Date().toISOString(),
        error: {
          code: 'START_FAILED',
          message: 'The run could not be started; upload the files again for a new migration'
        }
      },
      { from: ['QUEUED'] }
    );
    throw new AppError(
      'The run could not be started; upload the files again for a new migration',
      ErrorCodes.INTERNAL_ERROR,
      503
    );
  }

  return toDetail(queued);
}

export async function addMigrationStudentsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiMigrationParam,
  body: TPublicApiAddMigrationStudents
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  const run = await getOwnedRun(orgId, params.migrationId);
  if (run.status !== 'ANALYZED' || !run.packageStorageKey) {
    throw new AppError('Students can only be added to an analyzed migration', ErrorCodes.CONFLICT, 409);
  }

  const storedPackage = await readMigrationPackage(orgId, run.id, run.packageStorageKey);
  const packageResult = ZMigrationConvertedPackage.safeParse(storedPackage);
  if (!packageResult.success) {
    throw new AppError('The analyzed migration package is invalid', ErrorCodes.INTERNAL_ERROR, 500);
  }

  const existingBySourceId = new Map(packageResult.data.students.map((student) => [student.sourceId, student]));
  const existingByEmail = new Map(
    packageResult.data.students.map((student) => [student.email.trim().toLowerCase(), student])
  );
  const studentsToAdd = body.students.filter((student) => {
    const existing = existingBySourceId.get(student.sourceId) ?? existingByEmail.get(student.email.toLowerCase());
    if (!existing) return true;

    const sameStudent =
      existing.sourceId === student.sourceId &&
      existing.email.trim().toLowerCase() === student.email.toLowerCase() &&
      existing.name === student.name &&
      JSON.stringify(existing.enrollments) === JSON.stringify(student.enrollments);
    if (!sameStudent) {
      throw new AppError(
        'A student with this sourceId or email is already in the migration',
        ErrorCodes.CONFLICT,
        409,
        'students'
      );
    }

    return false;
  });

  if (studentsToAdd.length === 0) return toDetail(run);

  const parsedPackage = ZMigrationConvertedPackage.safeParse({
    ...packageResult.data,
    students: [...packageResult.data.students, ...studentsToAdd]
  });
  if (!parsedPackage.success) {
    throw new AppError('The students do not match the migration package', ErrorCodes.VALIDATION_ERROR, 400, 'students');
  }

  const plan = await planFor(orgId, parsedPackage.data);
  const existingPlan = run.plan as (typeof plan & { failedFiles?: unknown[] }) | null;
  const nextPlan = existingPlan?.failedFiles ? { ...plan, failedFiles: existingPlan.failedFiles } : plan;
  const packageStorageKey = await storeMigrationPackage(orgId, run.id, parsedPackage.data);
  let updated: TMigrationRun | null;

  try {
    updated = await updateMigrationRun(
      orgId,
      run.id,
      { packageStorageKey, plan: nextPlan },
      { from: ['ANALYZED'], expectedPackageStorageKey: run.packageStorageKey }
    );
  } catch (error) {
    await removeStoredPackage(packageStorageKey);
    throw error;
  }

  if (!updated) {
    await removeStoredPackage(packageStorageKey);
    throw new AppError('The migration changed while students were being added; try again', ErrorCodes.CONFLICT, 409);
  }

  await removeStoredPackage(run.packageStorageKey);

  return toDetail(updated);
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
