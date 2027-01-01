import { createHash } from 'node:crypto';

import { db } from '@cio/db/drizzle';
import { getMigrationJobState } from '@cio/jobs';
import { getJobStep, listJobStepsByRun, upsertJobStep } from '@cio/db/queries/jobs';
import {
  ACTIVE_MIGRATION_RUN_STATUSES,
  getMigrationRun,
  listMigrationRunUploads,
  listStaleMigrationRuns,
  logMigrationQueryFailure,
  updateMigrationRun
} from '@cio/db/queries/migration';
import { getOrganizationMembersByNormalizedEmails } from '@cio/db/queries/organization';
import type { TMigrationRun, TMigrationRunStatus } from '@cio/db/types';
import { ROLE } from '@cio/utils/constants';
import { AppError } from '@cio/utils/errors';
import { ZMigrationConvertedPackage, type TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { isOrgOnPaidPlan } from '../agent/usage';
import { runSideEffects, type TJoinTransaction } from '../../utils/join-transaction';
import type { TRemoteMediaDeps } from '../assets/remote-media';
import { MigrationUploadRefused, type TMigrationArchive, type TPinnedUpload } from './archive';
import { copyMigrationCourseMedia, MIGRATION_MEDIA_BUDGET_MS } from './media';
import { writeMigrationCourse, type TMigrationFailedItem, type TMigrationItemCounts } from './write-course';

export const MIGRATION_JOB_DOMAIN = 'course-import';

export type TMigrationCourseOutcome =
  | {
      sourceId: string;
      title: string;
      status: 'committed';
      courseId: string;
      counts: TMigrationItemCounts;
      warnings: string[];
      failedItems: TMigrationFailedItem[];
    }
  | { sourceId: string; title: string; status: 'failed'; error: { code: string; message: string } };

export type TStagedStudent = {
  sourceId: string;
  email: string;
  name?: string;
  courseSourceIds: string[];
  status: 'staged' | 'invalid';
  reason?: 'NO_IMPORTED_COURSE' | 'STAFF_EMAIL' | 'ARCHIVED_MEMBER';
};

export type TMigrationRunReport = {
  courses: TMigrationCourseOutcome[];
  students: TStagedStudent[];
  warnings: string[];
  skipped: TMigrationConvertedPackage['skipped'];
  /** Uploaded files that analysis could not use. */
  failedFiles?: TMigrationFailedFile[];
};

export type TMigrationFailedFile = { uploadId: string; fileName: string; code: string; message: string };

export type TRunMigrationInput = {
  organizationId: string;
  runId: string;
  loadPackage: (run: TMigrationRun) => Promise<unknown>;
  /** Tests replace DNS and the network; production uses the SSRF-guarded defaults. */
  mediaDeps?: TRemoteMediaDeps;
  /** Opens the copy of an analyzed upload; called only when the package has files from it. */
  openArchive?: (upload: TPinnedUpload) => Promise<TMigrationArchive>;
};

class MigrationCancelled extends Error {}

/** Keeps a step key within job_step.step_key's 96 characters whatever the source id. */
export const sourceIdDigest = (sourceId: string) => createHash('sha256').update(sourceId).digest('hex').slice(0, 32);

const stepKey = {
  media: 'media',
  course: (sourceId: string) => `course:${sourceIdDigest(sourceId)}`,
  students: 'students'
};

function safeError(error: unknown) {
  if (error instanceof AppError && error.statusCode < 500) return { code: error.code, message: error.message };

  const code = (error as { code?: unknown })?.code;

  return {
    code: typeof code === 'string' ? code : 'COURSE_WRITE_FAILED',
    message: 'The course could not be written; nothing from it was saved'
  };
}

async function assertNotCancelled(organizationId: string, runId: string) {
  const run = await getMigrationRun(organizationId, runId);
  if (!run || run.cancelRequestedAt) throw new MigrationCancelled();
}

function countMedia(pkg: TMigrationConvertedPackage) {
  let links = 0;
  let archived = 0;
  for (const course of pkg.courses) {
    const refs = [
      course.bannerImage,
      ...course.lessons.flatMap((lesson) => lesson.blocks.map((block) => ('media' in block ? block.media : undefined)))
    ];
    for (const ref of refs) {
      if (!ref) continue;
      if ('url' in ref) links += 1;
      else archived += 1;
    }
  }

  return { links, archived };
}

async function stageMedia(run: TMigrationRun, pkg: TMigrationConvertedPackage) {
  const existing = await getJobStep(MIGRATION_JOB_DOMAIN, run.id, stepKey.media);
  if (existing?.status === 'completed') return;

  const { links, archived } = countMedia(pkg);

  await upsertJobStep({
    domain: MIGRATION_JOB_DOMAIN,
    runId: run.id,
    stepKey: stepKey.media,
    status: 'completed',
    result: { mode: 'copy', links, archived },
    finishedAt: new Date().toISOString()
  });
}

async function writeCourseStep(
  run: TMigrationRun,
  actor: { profileId: string; isPaidPlan: boolean },
  course: TMigrationConvertedPackage['courses'][number],
  media: { deps?: TRemoteMediaDeps; archive?: TMigrationArchive }
): Promise<TMigrationCourseOutcome> {
  const key = stepKey.course(course.sourceId);
  const done = await getJobStep(MIGRATION_JOB_DOMAIN, run.id, key);
  if (done?.status === 'completed' || done?.status === 'failed') {
    return done.result as unknown as TMigrationCourseOutcome;
  }

  const sideEffects: TJoinTransaction['sideEffects'] = [];
  try {
    const copied = await copyMigrationCourseMedia({
      organizationId: run.organizationId,
      actorProfileId: actor.profileId,
      sourceSystem: run.sourceSystem,
      course,
      deadline: Date.parse(run.startedAt ?? new Date().toISOString()) + MIGRATION_MEDIA_BUDGET_MS,
      deps: media.deps,
      archive: media.archive
    });
    const outcome = await db.transaction(async (tx) => {
      const result = await writeMigrationCourse({
        organizationId: run.organizationId,
        actorProfileId: actor.profileId,
        sourceSystem: run.sourceSystem,
        runId: run.id,
        isPaidPlan: actor.isPaidPlan,
        course,
        join: { tx, sideEffects },
        media: copied
      });
      const committed: TMigrationCourseOutcome = {
        sourceId: course.sourceId,
        title: course.title,
        status: 'committed',
        ...result
      };
      await upsertJobStep(
        {
          domain: MIGRATION_JOB_DOMAIN,
          runId: run.id,
          stepKey: key,
          status: 'completed',
          result: committed as unknown as Record<string, unknown>,
          finishedAt: new Date().toISOString()
        },
        tx
      );

      return committed;
    });
    await runSideEffects(sideEffects);

    return outcome;
  } catch (error) {
    logMigrationQueryFailure('writeMigrationCourse', error);
    const failed: TMigrationCourseOutcome = {
      sourceId: course.sourceId,
      title: course.title,
      status: 'failed',
      error: safeError(error)
    };
    await upsertJobStep({
      domain: MIGRATION_JOB_DOMAIN,
      runId: run.id,
      stepKey: key,
      status: 'failed',
      result: failed as unknown as Record<string, unknown>,
      error: failed.error,
      finishedAt: new Date().toISOString()
    });

    return failed;
  }
}

/**
 * Students are only staged: no member, invite or seat is created before launch. A student is invalid when the
 * email belongs to staff or an archived member, or when none of their courses landed.
 */
async function stageStudents(
  run: TMigrationRun,
  pkg: TMigrationConvertedPackage,
  committedCourses: Set<string>
): Promise<TStagedStudent[]> {
  const done = await getJobStep(MIGRATION_JOB_DOMAIN, run.id, stepKey.students);
  if (done?.status === 'completed') return (done.result as { students: TStagedStudent[] }).students;

  const emails = pkg.students.map((student) => student.email.trim().toLowerCase());
  const members = new Map(
    (await getOrganizationMembersByNormalizedEmails(run.organizationId, emails)).map((member) => [
      member.normalizedEmail,
      member
    ])
  );

  const students = pkg.students.map((student, index): TStagedStudent => {
    const email = emails[index]!;
    const member = members.get(email);
    const courseSourceIds = student.enrollments
      .map((enrollment) => enrollment.courseSourceId)
      .filter((sourceId) => committedCourses.has(sourceId));
    const base = { sourceId: student.sourceId, email, name: student.name, courseSourceIds };

    if (member && member.roleId !== ROLE.STUDENT) return { ...base, status: 'invalid', reason: 'STAFF_EMAIL' };
    if (member?.status === 'ARCHIVED') return { ...base, status: 'invalid', reason: 'ARCHIVED_MEMBER' };
    if (student.enrollments.length > 0 && courseSourceIds.length === 0) {
      return { ...base, status: 'invalid', reason: 'NO_IMPORTED_COURSE' };
    }

    return { ...base, status: 'staged' };
  });

  await upsertJobStep({
    domain: MIGRATION_JOB_DOMAIN,
    runId: run.id,
    stepKey: stepKey.students,
    status: 'completed',
    result: { students },
    finishedAt: new Date().toISOString()
  });

  return students;
}

export function migrationRunStatus(
  courses: TMigrationCourseOutcome[],
  students: TStagedStudent[]
): TMigrationRunStatus {
  const committed = courses.filter((course) => course.status === 'committed');
  const failed = courses.length - committed.length;
  const failedItems = committed.some((course) => course.failedItems.length > 0);
  const invalid = students.filter((student) => student.status === 'invalid').length;

  if (courses.length > 0 && committed.length === 0) return 'FAILED';
  if (failed > 0 || failedItems || invalid > 0) return 'PARTIAL';

  return 'SUCCEEDED';
}

function countsOf(report: TMigrationRunReport) {
  return {
    coursesCommitted: report.courses.filter((course) => course.status === 'committed').length,
    coursesFailed: report.courses.filter((course) => course.status === 'failed').length,
    itemsFailed: report.courses.reduce(
      (sum, course) => sum + ('failedItems' in course ? course.failedItems.length : 0),
      0
    ),
    studentsStaged: report.students.filter((student) => student.status === 'staged').length,
    studentsInvalid: report.students.filter((student) => student.status === 'invalid').length,
    skipped: report.skipped.length,
    warnings:
      report.warnings.length +
      report.courses.reduce((sum, course) => sum + ('warnings' in course ? course.warnings.length : 0), 0)
  };
}

async function finish(run: TMigrationRun, status: TMigrationRunStatus, patch: Partial<TMigrationRun> = {}) {
  return updateMigrationRun(
    run.organizationId,
    run.id,
    { ...patch, status, finishedAt: new Date().toISOString() },
    { from: ['RUNNING'] }
  );
}

function failedFilesOf(run: TMigrationRun): TMigrationFailedFile[] {
  return ((run.plan as { failedFiles?: TMigrationFailedFile[] } | null)?.failedFiles ?? []).map(
    ({ uploadId, fileName, code, message }) => ({ uploadId, fileName, code, message })
  );
}

/** Analysis gives each run one package, from its first analyzed file, so that file is the one opened. */
async function openRunUpload(run: TMigrationRun, open: NonNullable<TRunMigrationInput['openArchive']>) {
  const upload = (await listMigrationRunUploads(run.organizationId, run.id)).find((row) => row.status === 'ANALYZED');

  return open(upload ?? { storageKey: null, sha256: null });
}

/** Outcomes checkpointed by any attempt, so a retry that stops early still reports courses an earlier one committed. */
async function savedCourseOutcomes(runId: string) {
  const steps = await listJobStepsByRun(MIGRATION_JOB_DOMAIN, runId);

  return steps
    .filter((step) => step.stepKey.startsWith('course:') && step.result)
    .map((step) => step.result as unknown as TMigrationCourseOutcome);
}

/**
 * Runs a queued migration: each course's remote media copied, then the course in its own transaction, students staged,
 * then the report. Each step is checkpointed in `job_step`, so a retried job skips what already committed.
 * A cancel request stops the run before its next step or course; committed work stays.
 */
export async function runMigration(input: TRunMigrationInput): Promise<TMigrationRun | null> {
  const queued = await getMigrationRun(input.organizationId, input.runId);
  if (!queued || !['QUEUED', 'RUNNING'].includes(queued.status)) return queued;

  const run = await updateMigrationRun(
    input.organizationId,
    input.runId,
    { status: 'RUNNING', startedAt: queued.startedAt ?? new Date().toISOString() },
    { from: ['QUEUED', 'RUNNING'] }
  );
  if (!run) return null;

  const parsed = ZMigrationConvertedPackage.safeParse(await input.loadPackage(run));
  if (!parsed.success) {
    return finish(run, 'FAILED', { error: { code: 'INVALID_PACKAGE', message: 'The stored package is not valid' } });
  }
  if (!run.createdByProfileId) {
    return finish(run, 'FAILED', {
      error: { code: 'ACTOR_MISSING', message: 'The person who started this run no longer exists' }
    });
  }

  const pkg = parsed.data;
  let archive: TMigrationArchive | undefined;
  try {
    await assertNotCancelled(run.organizationId, run.id);
    await stageMedia(run, pkg);
    if (input.openArchive && countMedia(pkg).archived > 0) archive = await openRunUpload(run, input.openArchive);
    const media = { deps: input.mediaDeps, archive };

    const courses: TMigrationCourseOutcome[] = [];
    const actor = { profileId: run.createdByProfileId, isPaidPlan: await isOrgOnPaidPlan(run.organizationId) };
    for (const course of pkg.courses) {
      await assertNotCancelled(run.organizationId, run.id);
      courses.push(await writeCourseStep(run, actor, course, media));
    }

    await assertNotCancelled(run.organizationId, run.id);
    const committed = new Set(
      courses.filter((course) => course.status === 'committed').map((course) => course.sourceId)
    );
    const students = await stageStudents(run, pkg, committed);

    const report: TMigrationRunReport = {
      courses,
      students,
      warnings: [],
      skipped: pkg.skipped,
      failedFiles: failedFilesOf(run)
    };

    return finish(run, migrationRunStatus(courses, students), { report, counts: countsOf(report) });
  } catch (error) {
    if (error instanceof MigrationUploadRefused) {
      return finish(run, 'FAILED', { error: { code: error.code, message: error.message } });
    }
    if (!(error instanceof MigrationCancelled)) throw error;
    const report: TMigrationRunReport = {
      courses: await savedCourseOutcomes(run.id),
      students: [],
      warnings: [],
      skipped: pkg.skipped,
      failedFiles: failedFilesOf(run)
    };

    return finish(run, 'CANCELLED', { report, counts: countsOf(report) });
  } finally {
    await archive?.close();
  }
}

/**
 * Called when the job has used all its retries: the run is PARTIAL if any course committed, otherwise FAILED. A run
 * that never started is FAILED, or CANCELLED when a cancel was accepted, which frees its source for a new run.
 */
export async function finishExhaustedMigrationRun(organizationId: string, runId: string) {
  const run = await getMigrationRun(organizationId, runId);
  if (run?.status === 'QUEUED') {
    const finishedAt = new Date().toISOString();
    const failed = await updateMigrationRun(
      organizationId,
      runId,
      {
        status: 'FAILED',
        finishedAt,
        error: { code: 'RETRIES_EXHAUSTED', message: 'The run could not start before its retries ran out' }
      },
      { from: ['QUEUED'], notCancelled: true }
    );
    return (
      failed ?? updateMigrationRun(organizationId, runId, { status: 'CANCELLED', finishedAt }, { from: ['QUEUED'] })
    );
  }
  if (!run || run.status !== 'RUNNING') return run;

  const courses = await savedCourseOutcomes(runId);
  const landed = courses.some((course) => course.status === 'committed');
  const report: TMigrationRunReport = {
    courses,
    students: [],
    warnings: ['The run stopped after its retries ran out'],
    skipped: [],
    failedFiles: failedFilesOf(run)
  };

  return finish(run, landed ? 'PARTIAL' : 'FAILED', {
    report,
    counts: countsOf(report),
    error: { code: 'RETRIES_EXHAUSTED', message: 'The run stopped after its retries ran out' }
  });
}

const FINISHED_JOB_STATES = new Set(['completed', 'failed', 'unknown']);

/** Whether a job can no longer move its run on; `state` is null when the job is gone. */
export const isMigrationJobOver = (state: string | null) => !state || FINISHED_JOB_STATES.has(state);

/**
 * Ends runs left unfinished since before `staleBeforeIso` whose job is gone or finished, which frees their source. A
 * RUNNING run ends as one out of retries, keeping what it imported; any other is FAILED, or CANCELLED when a cancel was
 * accepted. A run whose job is still queued, delayed or running is left alone.
 */
export async function reapStalledMigrationRuns(staleBeforeIso: string): Promise<TMigrationRun[]> {
  const reaped: TMigrationRun[] = [];
  for (const run of await listStaleMigrationRuns(staleBeforeIso, { from: ACTIVE_MIGRATION_RUN_STATUSES })) {
    const status = run.status as 'QUEUED' | 'RUNNING' | 'ANALYZING';
    if (!isMigrationJobOver(await getMigrationJobState(run.id, status))) continue;

    if (status === 'RUNNING') {
      const finished = await finishExhaustedMigrationRun(run.organizationId, run.id);
      if (finished) reaped.push(finished);
      continue;
    }

    const finishedAt = new Date().toISOString();
    const ended =
      (await updateMigrationRun(
        run.organizationId,
        run.id,
        {
          status: 'FAILED',
          finishedAt,
          error: { code: 'RUN_STALLED', message: 'The migration stopped without finishing; start a new one' }
        },
        { from: [status], notCancelled: true }
      )) ??
      (await updateMigrationRun(run.organizationId, run.id, { status: 'CANCELLED', finishedAt }, { from: [status] }));
    if (ended) reaped.push(ended);
  }

  return reaped;
}
