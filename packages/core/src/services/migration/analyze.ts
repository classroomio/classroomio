import { readFile, stat } from 'node:fs/promises';

import { PackageError } from '@cio/activity-packages';
import { getMigrationRun, updateMigrationRun } from '@cio/db/queries/migration';
import type { TMigrationRun } from '@cio/db/types';
import { formatMigrationPackageIssues, ZMigrationPackage } from '@cio/utils/validation/migration';

import { isOrgOnPaidPlan } from '../agent/usage';
import { getRemainingStudentSeats } from '../organization/student-capacity';
import { detectMigrationFileFormat, MIGRATION_ARCHIVE_LIMITS, openMigrationArchive } from './archive';
import { pinMigrationUpload, storeMigrationPackage } from './package-storage';
import { planMigration } from './plan';

/** A package file is parsed in memory, so it has its own cap below the upload limit. */
export const MIGRATION_JSON_MAX_BYTES = 100 * 1024 * 1024;

export type TAnalyzeMigrationInput = {
  organizationId: string;
  runId: string;
  /** Downloads the run's upload to a temporary file the caller cleans up with `dispose`. */
  downloadUpload: (run: TMigrationRun) => Promise<{ filePath: string; dispose: () => Promise<void> }>;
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
    json = JSON.parse(await readFile(filePath, 'utf8'));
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

/** Runs the archive safety checks (a tar.gz is extracted to a temporary folder and removed); no converter reads it yet. */
async function checkArchive(filePath: string, format: 'zip' | 'tar_gz') {
  try {
    const archive = await openMigrationArchive(filePath, format, MIGRATION_ARCHIVE_LIMITS);
    await archive.close();
  } catch (error) {
    if (!(error instanceof PackageError)) throw error;
    throw new AnalysisFailed({
      code: 'UNSAFE_ARCHIVE',
      message: ARCHIVE_MESSAGES[error.code] ?? 'The archive could not be opened'
    });
  }

  throw new AnalysisFailed({
    code: 'UNSUPPORTED_FORMAT',
    message:
      'Archives such as Moodle backups and Common Cartridge exports cannot be imported yet; upload a .json package'
  });
}

async function fail(run: TMigrationRun, error: TAnalysisError) {
  return updateMigrationRun(
    run.organizationId,
    run.id,
    { status: 'FAILED', finishedAt: new Date().toISOString(), error },
    { from: ['ANALYZING'] }
  );
}

/**
 * Analyzes an uploaded file: the format is read from its bytes and a package file is validated, stored and planned.
 * Archives pass the safety checks before anything is extracted, then fail because no converter reads them yet.
 * The run ends ANALYZED, or FAILED with the reason.
 * A download or storage error is thrown so the job retries.
 */
export async function analyzeMigrationUpload(input: TAnalyzeMigrationInput): Promise<TMigrationRun | null> {
  const run = await getMigrationRun(input.organizationId, input.runId);
  if (!run || run.status !== 'ANALYZING') return run;
  if (run.cancelRequestedAt) {
    return updateMigrationRun(
      run.organizationId,
      run.id,
      { status: 'CANCELLED', finishedAt: new Date().toISOString() },
      { from: ['ANALYZING'] }
    );
  }
  if (!run.uploadStorageKey) return fail(run, { code: 'UPLOAD_MISSING', message: 'The run has no uploaded file' });

  const file = await input.downloadUpload(run);
  try {
    const format = await detectMigrationFileFormat(file.filePath);
    if (!format) {
      throw new AnalysisFailed({
        code: 'UNSUPPORTED_FORMAT',
        message: 'The file is not a migration package, Moodle backup or Common Cartridge export'
      });
    }
    if (format !== 'json') await checkArchive(file.filePath, format);

    const pkg = await readPackage(file.filePath);
    const sourceSystem = pkg.source.system;
    const [isPaidPlan, remainingSeats] = await Promise.all([
      isOrgOnPaidPlan(run.organizationId),
      getRemainingStudentSeats(run.organizationId)
    ]);
    const plan = await planMigration({
      organizationId: run.organizationId,
      sourceSystem,
      isPaidPlan,
      remainingSeats,
      package: pkg
    });
    const packageStorageKey = await storeMigrationPackage(run.organizationId, run.id, pkg);
    const pinned = await pinMigrationUpload(run.organizationId, run.id, file.filePath);

    return await updateMigrationRun(
      run.organizationId,
      run.id,
      {
        status: 'ANALYZED',
        sourceSystem,
        packageStorageKey,
        plan,
        uploadStorageKey: pinned.key,
        uploadSha256: pinned.sha256
      },
      { from: ['ANALYZING'] }
    );
  } catch (error) {
    if (error instanceof AnalysisFailed) return fail(run, error.error);
    throw error;
  } finally {
    await file.dispose();
  }
}

/** Called when the analysis job has used all its retries. */
export async function finishExhaustedMigrationAnalysis(organizationId: string, runId: string) {
  const run = await getMigrationRun(organizationId, runId);
  if (!run || run.status !== 'ANALYZING') return run;

  return fail(run, { code: 'ANALYSIS_FAILED', message: 'The file could not be analyzed; upload it again' });
}
