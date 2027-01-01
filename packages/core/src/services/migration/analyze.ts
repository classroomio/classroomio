import { readFile, stat } from 'node:fs/promises';

import { PackageError } from '@cio/activity-packages';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  getMigrationRun,
  listMigrationRunUploads,
  updateMigrationRun,
  updateMigrationUpload,
  type TMigrationRunPatch,
  type TMigrationUploadPatch
} from '@cio/db/queries/migration';
import type { TMigrationRun, TMigrationUpload } from '@cio/db/types';
import {
  formatMigrationPackageIssues,
  ZMigrationConvertedPackage,
  ZMigrationPackage,
  type TMigrationConvertedPackage
} from '@cio/utils/validation/migration';

import { isOrgOnPaidPlan } from '../agent/usage';
import { getRemainingStudentSeats } from '../organization/student-capacity';
import {
  detectMigrationFileFormat,
  MIGRATION_ARCHIVE_LIMITS,
  openMigrationArchive,
  type TMigrationArchive,
  type TMigrationFileFormat
} from './archive';
import { convertMigrationExport, MigrationConversionError, type TExportFiles } from './converters';
import { addArchiveMediaChecksums } from './media';
import { migrationUploadKey, pinMigrationUpload, storeMigrationPackage } from './package-storage';
import { planMigration } from './plan';

/** A package file is parsed in memory, so it has its own cap below the upload limit. */
export const MIGRATION_JSON_MAX_BYTES = 100 * 1024 * 1024;

export type TAnalyzeMigrationInput = {
  organizationId: string;
  runId: string;
  /** Downloads a stored object to a temporary file the caller cleans up with `dispose`. */
  download: (key: string) => Promise<{ filePath: string; dispose: () => Promise<void> }>;
};

type TAnalysisError = { code: string; message: string; issues?: Array<{ path: string; message: string }> };

class AnalysisFailed extends Error {
  constructor(readonly error: TAnalysisError) {
    super(error.message);
  }
}

const ARCHIVE_MESSAGES: Record<string, string> = {
  too_many_entries: 'The archive has too many files',
  total_too_large: 'The archive expands to more than the allowed size',
  compression_bomb: 'The archive is compressed too much to be safe to open',
  symlink_rejected: 'The archive contains links, which are not allowed',
  encrypted_entry: 'The archive contains encrypted files',
  unsafe_path: 'The archive contains a file outside its own folder, or a device or other special file'
};

async function readPackage(filePath: string) {
  if ((await stat(filePath)).size > MIGRATION_JSON_MAX_BYTES) {
    throw new AnalysisFailed({
      code: 'PACKAGE_TOO_LARGE',
      message: `A package file can be at most ${MIGRATION_JSON_MAX_BYTES / 1024 / 1024} MB; split the export into several packages`
    });
  }

  let json: unknown;
  try {
    json = JSON.parse((await readFile(filePath, 'utf8')).replace(/^\uFEFF/, ''));
  } catch {
    throw new AnalysisFailed({ code: 'INVALID_PACKAGE', message: 'The file is not valid JSON' });
  }

  const parsed = ZMigrationPackage.safeParse(json);
  if (!parsed.success) {
    throw new AnalysisFailed({
      code: 'INVALID_PACKAGE',
      message: 'The package does not match the migration package format',
      issues: formatMigrationPackageIssues(parsed.error).slice(0, 50)
    });
  }

  return parsed.data;
}

function exportFiles(archive: TMigrationArchive): TExportFiles {
  return {
    paths: archive.files,
    async readBytes(path, maxBytes) {
      const file = await archive.extract(path, maxBytes);
      try {
        return await readFile(file.filePath);
      } finally {
        await file.dispose();
      }
    }
  };
}

/**
 * Opens an archive once its safety checks pass (a tar.gz is extracted to a temporary folder, removed afterwards)
 * and converts it with the converter its contents call for.
 */
async function convertArchive(filePath: string, format: 'zip' | 'tar_gz'): Promise<TMigrationConvertedPackage> {
  let archive: TMigrationArchive;
  try {
    archive = await openMigrationArchive(filePath, format, MIGRATION_ARCHIVE_LIMITS);
  } catch (error) {
    if (!(error instanceof PackageError)) throw error;
    throw new AnalysisFailed({
      code: 'UNSAFE_ARCHIVE',
      message: error.details.nested
        ? 'The archive is compressed twice; decompress it once and upload it again'
        : (ARCHIVE_MESSAGES[error.code] ?? 'The archive could not be opened')
    });
  }

  try {
    const parsed = ZMigrationConvertedPackage.safeParse(await convertMigrationExport(exportFiles(archive)));
    if (!parsed.success) {
      throw new AnalysisFailed({
        code: 'INVALID_PACKAGE',
        message: 'The export converted into a package that is not valid',
        issues: formatMigrationPackageIssues(parsed.error).slice(0, 50)
      });
    }
    await addArchiveMediaChecksums(parsed.data, archive);

    return parsed.data;
  } catch (error) {
    if (error instanceof MigrationConversionError) {
      throw new AnalysisFailed({ code: error.code, message: error.message });
    }
    throw error;
  } finally {
    await archive.close();
  }
}

async function cancel(run: TMigrationRun, dbClient?: DbOrTxClient) {
  return updateMigrationRun(
    run.organizationId,
    run.id,
    { status: 'CANCELLED', finishedAt: new Date().toISOString() },
    { from: ['ANALYZING'] },
    dbClient
  );
}

/** Writes the analysis result, or CANCELLED when a cancel was accepted first. */
async function settle(run: TMigrationRun, patch: TMigrationRunPatch, dbClient?: DbOrTxClient) {
  const settled = await updateMigrationRun(
    run.organizationId,
    run.id,
    patch,
    { from: ['ANALYZING'], notCancelled: true },
    dbClient
  );

  return settled ?? cancel(run, dbClient);
}

async function fail(run: TMigrationRun, error: TAnalysisError) {
  return settle(run, { status: 'FAILED', finishedAt: new Date().toISOString(), error });
}

type TFileOutcome = { upload: TMigrationUpload; patch: TMigrationUploadPatch; pkg?: TMigrationConvertedPackage };

/** Checks one file; the run's first valid package is kept as a copy of its bytes where no upload link can write. */
async function analyzeFile(
  run: TMigrationRun,
  upload: TMigrationUpload,
  download: TAnalyzeMigrationInput['download'],
  hasPackage: boolean
): Promise<TFileOutcome> {
  const file = await download(migrationUploadKey(run.organizationId, upload.id));
  let format: TMigrationFileFormat | null = null;
  try {
    format = await detectMigrationFileFormat(file.filePath);
    if (!format) {
      throw new AnalysisFailed({
        code: 'UNSUPPORTED_FORMAT',
        message: 'The file is not a migration package, Moodle backup or Common Cartridge export'
      });
    }
    const pkg = format === 'json' ? await readPackage(file.filePath) : await convertArchive(file.filePath, format);
    if (hasPackage) {
      throw new AnalysisFailed({
        code: 'MERGE_NOT_SUPPORTED',
        message: 'Only one package per migration can be imported for now; upload this file again for its own migration'
      });
    }
    const pinned = await pinMigrationUpload(run.organizationId, run.id, file.filePath);

    return {
      upload,
      pkg,
      patch: {
        status: 'ANALYZED',
        format,
        storageKey: pinned.key,
        sha256: pinned.sha256,
        sourceSystem: pkg.source.system,
        courseCount: pkg.courses.length,
        error: null
      }
    };
  } catch (error) {
    if (error instanceof AnalysisFailed) return { upload, patch: { status: 'FAILED', format, error: error.error } };
    throw error;
  } finally {
    await file.dispose();
  }
}

/**
 * Analyzes a run's uploaded files in order: each file's format is read from its bytes, archives pass the safety
 * checks before anything is extracted and are then converted, and a package file is validated.
 * The run is ANALYZED when a file gives a package, with the files that failed listed in its plan; FAILED when none
 * does; CANCELLED when a cancel was accepted first. A download or storage error is thrown so the job retries.
 */
export async function analyzeMigrationUpload(input: TAnalyzeMigrationInput): Promise<TMigrationRun | null> {
  const run = await getMigrationRun(input.organizationId, input.runId);
  if (!run || run.status !== 'ANALYZING') return run;
  if (run.cancelRequestedAt) return cancel(run);

  const uploads = await listMigrationRunUploads(run.organizationId, run.id);
  if (uploads.length === 0) return fail(run, { code: 'UPLOAD_MISSING', message: 'The run has no uploaded file' });

  const outcomes: TFileOutcome[] = [];
  for (const upload of uploads) {
    const current = await getMigrationRun(run.organizationId, run.id);
    if (!current || current.status !== 'ANALYZING') return current;
    if (current.cancelRequestedAt) return cancel(current);
    outcomes.push(
      await analyzeFile(
        run,
        upload,
        input.download,
        outcomes.some((outcome) => outcome.pkg)
      )
    );
  }

  const pkg = outcomes.find((outcome) => outcome.pkg)?.pkg;
  const failedFiles = outcomes
    .filter((outcome) => outcome.patch.status === 'FAILED')
    .map(({ upload, patch }) => ({ uploadId: upload.id, fileName: upload.fileName, ...patch.error! }));

  let runPatch: TMigrationRunPatch;
  if (pkg) {
    const [isPaidPlan, remainingSeats] = await Promise.all([
      isOrgOnPaidPlan(run.organizationId),
      getRemainingStudentSeats(run.organizationId)
    ]);
    const plan = await planMigration({
      organizationId: run.organizationId,
      sourceSystem: pkg.source.system,
      isPaidPlan,
      remainingSeats,
      package: pkg
    });
    const packageStorageKey = await storeMigrationPackage(run.organizationId, run.id, pkg);
    runPatch = {
      status: 'ANALYZED',
      sourceSystem: pkg.source.system,
      packageStorageKey,
      plan: { ...plan, failedFiles }
    };
  } else {
    runPatch = {
      status: 'FAILED',
      finishedAt: new Date().toISOString(),
      error: { code: 'NO_FILE_ANALYZED', message: 'None of the files could be analyzed; each file lists its reason' }
    };
  }

  return db.transaction(async (tx) => {
    for (const { upload, patch } of outcomes) await updateMigrationUpload(run.organizationId, upload.id, patch, tx);

    return settle(run, runPatch, tx);
  });
}

/** Called when the analysis job has used all its retries: the run is FAILED, or CANCELLED when a cancel was accepted. */
export async function finishExhaustedMigrationAnalysis(organizationId: string, runId: string) {
  const run = await getMigrationRun(organizationId, runId);
  if (!run || run.status !== 'ANALYZING') return run;

  return fail(run, { code: 'ANALYSIS_FAILED', message: 'The file could not be analyzed; upload it again' });
}
