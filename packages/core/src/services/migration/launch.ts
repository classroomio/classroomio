import * as z from 'zod';

import { getCourseById, getOrgCourseGroups } from '@cio/db/queries/course';
import { getCourseContentItems } from '@cio/db/queries/course/content';
import { getJobStep, listJobStepsByRun, upsertJobStep } from '@cio/db/queries/jobs';
import {
  getMigrationMemberIdsByEmails,
  getMigrationRun,
  listStaleMigrationRuns,
  updateMigrationRun,
  upsertMigrationSourceMap
} from '@cio/db/queries/migration';
import type { TMigrationLaunchStatus, TMigrationRun } from '@cio/db/types';

import { getMigrationLaunchJobState } from '@cio/jobs';
import { ContentType } from '@cio/utils/constants';
import { AppError } from '@cio/utils/errors';
import { type TJoinTransaction, afterCommit } from '../../utils/join-transaction';
import { CourseBulkEnrollError, runCourseBulkEnroll, type TCourseBulkEnrollResult } from '../course/bulk-enroll';
import { captureCoursePublished, updateCourse } from '../course/course';
import { ensureCourseSlug } from '../course/landing-page';
import { captureServerEvents } from '../posthog';
import { emitCoursePublishWebhookEvent } from '../webhook/emit';
import { isMigrationJobOver, MIGRATION_JOB_DOMAIN, sourceIdDigest, type TMigrationRunReport } from './runner';

export const MIGRATION_LAUNCH_CHUNK_SIZE = 100;

export const ZMigrationLaunchOptions = z.object({
  launchId: z.uuid(),
  launchedByProfileId: z.uuid(),
  courseSourceIds: z.array(z.string()),
  publish: z.boolean(),
  sendEmail: z.boolean(),
  sendWebhooks: z.boolean()
});
export type TMigrationLaunchOptions = z.infer<typeof ZMigrationLaunchOptions>;

export type TMigrationLaunchCourse = {
  sourceId: string;
  courseId: string;
  published: boolean;
  error?: { code: string; message: string };
  enrolled: number;
  invited: number;
  alreadyEnrolled: number;
  alreadyInvited: number;
  failed: number;
};

export type TMigrationLaunchFailure = { sourceId: string; email: string; courseSourceId: string; reason: string };

export type TMigrationLaunchReport = {
  courses: TMigrationLaunchCourse[];
  failedStudents: TMigrationLaunchFailure[];
  options: Pick<TMigrationLaunchOptions, 'courseSourceIds' | 'publish' | 'sendEmail' | 'sendWebhooks'>;
};

type TCourseStep = { course: TMigrationLaunchCourse; failures: TMigrationLaunchFailure[] };

type TStudentResult = TCourseBulkEnrollResult | { email: string; status: 'failed'; reason: string };

const stepKey = (launchId: string, part: string) => `launch:${launchId}:${part}`;
const publishKey = (launchId: string, sourceId: string) => stepKey(launchId, `publish:${sourceIdDigest(sourceId)}`);
const courseKey = (launchId: string, sourceId: string) => stepKey(launchId, `course:${sourceIdDigest(sourceId)}`);
const chunkKeyPrefix = (launchId: string, sourceId: string) => stepKey(launchId, `chunk:${sourceIdDigest(sourceId)}:`);

const stagedFor = (report: TMigrationRunReport, sourceId: string) =>
  report.students.filter((student) => student.status === 'staged' && student.courseSourceIds.includes(sourceId));

function courseStepFrom(
  course: { sourceId: string; courseId: string },
  results: TStudentResult[],
  sourceIdByEmail: Map<string, string>
): TCourseStep {
  const count = (status: TStudentResult['status']) => results.filter((result) => result.status === status).length;

  return {
    course: {
      sourceId: course.sourceId,
      courseId: course.courseId,
      published: false,
      enrolled: count('enrolled'),
      invited: count('invited'),
      alreadyEnrolled: count('already_enrolled'),
      alreadyInvited: count('already_invited'),
      failed: count('failed')
    },
    failures: results.flatMap((result) =>
      result.status === 'failed'
        ? [
            {
              sourceId: sourceIdByEmail.get(result.email) ?? '',
              email: result.email,
              courseSourceId: course.sourceId,
              reason: result.reason
            }
          ]
        : []
    )
  };
}

/** A course's report from the chunks this launch committed; every other staged student failed with `reason`. */
function reportFromChunks(
  course: { sourceId: string; courseId: string },
  staged: TMigrationRunReport['students'],
  steps: Awaited<ReturnType<typeof listJobStepsByRun>>,
  launchId: string,
  reason: string
) {
  const saved = new Map(savedChunkResults(steps, launchId, course.sourceId).map((result) => [result.email, result]));

  return courseStepFrom(
    course,
    staged.map((student) => saved.get(student.email) ?? { email: student.email, status: 'failed' as const, reason }),
    new Map(staged.map((student) => [student.email, student.sourceId]))
  );
}

/** The student results of the chunks this launch committed for a course, from their checkpoints. */
function savedChunkResults(steps: Awaited<ReturnType<typeof listJobStepsByRun>>, launchId: string, sourceId: string) {
  const prefix = chunkKeyPrefix(launchId, sourceId);

  return steps.flatMap((step) =>
    step.stepKey.startsWith(prefix) && step.result
      ? (step.result as unknown as { results: TCourseBulkEnrollResult[] }).results
      : []
  );
}

/** A known refusal becomes a reported error; anything else is rethrown so the job retries. */
function knownError(error: unknown) {
  if (error instanceof AppError && error.statusCode < 500) return { code: error.code, message: error.message };
  if (error instanceof CourseBulkEnrollError) return { code: error.code, message: error.message };

  throw error;
}

const LEARNING_CONTENT_TYPES: string[] = [ContentType.Lesson, ContentType.Exercise, ContentType.Activity];

/** Refuses a course with nothing to learn from, and gives one without a public link its slug. */
async function prepareCourseForPublish(course: { courseId: string; title: string | null }) {
  const contentItems = await getCourseContentItems(course.courseId);
  if (!contentItems.some((item) => LEARNING_CONTENT_TYPES.includes(item.type))) {
    throw new AppError(
      'The course has no lessons or exercises, so it was not published; add content and launch it again',
      'COURSE_CONTENT_MISSING',
      400
    );
  }

  await ensureCourseSlug(course.courseId, course.title);
}

/** Publishes once per launch; a course unpublished since this launch published it is refused, never published again. */
async function publishStep(
  run: TMigrationRun,
  options: TMigrationLaunchOptions,
  course: { courseId: string; sourceId: string; title: string | null; isPublished: boolean }
): Promise<{ published: boolean; error?: { code: string; message: string } }> {
  const { courseId } = course;
  const key = publishKey(options.launchId, course.sourceId);
  const done = await getJobStep(MIGRATION_JOB_DOMAIN, run.id, key);
  if (done?.result) {
    const saved = done.result as { published: boolean; error?: { code: string; message: string } };
    if (saved.published && !course.isPublished) {
      return {
        published: false,
        error: { code: 'COURSE_UNPUBLISHED', message: 'The course was unpublished after this launch published it' }
      };
    }
    return saved;
  }

  let outcome: { published: boolean; error?: { code: string; message: string } };
  try {
    if (!course.isPublished) await prepareCourseForPublish(course);
    const { course: publishedCourse, publishChange } = await updateCourse(courseId, { isPublished: true });
    if (publishChange === 'published') {
      captureCoursePublished(publishedCourse, options.launchedByProfileId, 'import');
      if (options.sendWebhooks) {
        await emitCoursePublishWebhookEvent(courseId, publishChange, options.launchedByProfileId).catch((error) =>
          console.error('Migration launch publish webhook failed', { courseId, name: (error as Error)?.name })
        );
      }
    }
    outcome = { published: true };
  } catch (error) {
    outcome = { published: false, error: knownError(error) };
  }

  await upsertJobStep({
    domain: MIGRATION_JOB_DOMAIN,
    runId: run.id,
    stepKey: key,
    status: outcome.published ? 'completed' : 'failed',
    result: outcome,
    finishedAt: new Date().toISOString()
  });

  return outcome;
}

/**
 * In the chunk's transaction: checkpoints the chunk's results the first time it commits for this launch, writes a map
 * row for each student whose row now exists, and queues `learner_enrolled` for the students it enrolled, which runs
 * only once the chunk commits.
 */
async function recordChunk(
  run: TMigrationRun,
  launchId: string,
  course: { sourceId: string; courseId: string; isPaid: boolean },
  sourceIdByEmail: Map<string, string>,
  chunk: { results: TCourseBulkEnrollResult[]; index: number },
  join: TJoinTransaction
) {
  const { results } = chunk;
  const chunkKey = `${chunkKeyPrefix(launchId, course.sourceId)}${chunk.index}`;
  if (!(await getJobStep(MIGRATION_JOB_DOMAIN, run.id, chunkKey, join.tx))) {
    await upsertJobStep(
      {
        domain: MIGRATION_JOB_DOMAIN,
        runId: run.id,
        stepKey: chunkKey,
        status: 'completed',
        result: { results } as unknown as Record<string, unknown>,
        finishedAt: new Date().toISOString()
      },
      join.tx
    );
  }

  const enrolled = results.flatMap((result) => (result.status === 'enrolled' ? [result.profileId] : []));
  if (enrolled.length > 0) {
    await afterCommit(join, () =>
      captureServerEvents(
        enrolled.map((profileId) => ({
          event: 'learner_enrolled',
          distinctId: profileId,
          orgId: run.organizationId,
          properties: {
            course_id: course.courseId,
            is_paid: course.isPaid,
            enroll_source: 'migration',
            source: 'migration',
            migration_run_id: run.id
          }
        }))
      )
    );
  }

  const landed = results.filter((result) => result.status !== 'failed').map((result) => result.email);
  if (landed.length === 0) return;

  const tx = join.tx;
  const members = await getMigrationMemberIdsByEmails(run.organizationId, landed, tx);
  for (const member of members) {
    const sourceId = sourceIdByEmail.get(member.email);
    if (!sourceId) continue;

    await upsertMigrationSourceMap(
      run.organizationId,
      {
        sourceSystem: run.sourceSystem,
        sourceKind: 'student',
        sourceId,
        targetKind: 'organizationmember',
        targetId: member.memberId,
        runId: run.id
      },
      tx
    );
  }
}

/**
 * Enrolls a course's staged students once per launch. A retry keeps what this launch's committed chunks reported, so
 * a student it enrolled is not reported as already enrolled.
 */
async function enrollStep(
  run: TMigrationRun,
  options: TMigrationLaunchOptions,
  course: { sourceId: string; courseId: string; isPaid: boolean },
  report: TMigrationRunReport
): Promise<TCourseStep> {
  const key = courseKey(options.launchId, course.sourceId);
  const done = await getJobStep(MIGRATION_JOB_DOMAIN, run.id, key);
  if (done?.status === 'completed' && done.result) return done.result as unknown as TCourseStep;

  const chosen = stagedFor(report, course.sourceId);
  const sourceIdByEmail = new Map(chosen.map((student) => [student.email, student.sourceId]));
  const fullnamesByEmail = new Map(chosen.flatMap(({ email, name }) => (name ? [[email, name] as const] : [])));
  const saved = new Map(
    savedChunkResults(await listJobStepsByRun(MIGRATION_JOB_DOMAIN, run.id), options.launchId, course.sourceId).map(
      (result) => [result.email, result]
    )
  );

  let results: TStudentResult[] = [];
  if (chosen.length > 0) {
    try {
      const outcome = await runCourseBulkEnroll({
        organizationId: run.organizationId,
        actorProfileId: options.launchedByProfileId,
        courseId: course.courseId,
        emails: chosen.map((student) => student.email),
        fullnamesByEmail,
        chunkSize: MIGRATION_LAUNCH_CHUNK_SIZE,
        sendEmail: options.sendEmail,
        sendWebhooks: options.sendWebhooks,
        inChunk: (join, chunkResults, index) =>
          recordChunk(run, options.launchId, course, sourceIdByEmail, { results: chunkResults, index }, join)
      });
      results = outcome.results;
    } catch (error) {
      const reason = knownError(error).code;
      results = chosen.map((student) => ({ email: student.email, status: 'failed' as const, reason }));
    }
  }

  const result = courseStepFrom(
    course,
    results.map((entry) => saved.get(entry.email) ?? entry),
    sourceIdByEmail
  );
  await upsertJobStep({
    domain: MIGRATION_JOB_DOMAIN,
    runId: run.id,
    stepKey: key,
    status: 'completed',
    result: result as unknown as Record<string, unknown>,
    finishedAt: new Date().toISOString()
  });

  return result;
}

const hasLanded = (courses: TMigrationLaunchCourse[]) =>
  courses.some(
    (course) =>
      course.published || course.enrolled + course.invited + course.alreadyEnrolled + course.alreadyInvited > 0
  );

export function migrationLaunchStatus(report: TMigrationLaunchReport): TMigrationLaunchStatus {
  const landed = hasLanded(report.courses);
  const failed = report.failedStudents.length > 0 || report.courses.some((course) => course.error);

  if (!failed) return 'SUCCEEDED';

  return landed ? 'PARTIAL' : 'FAILED';
}

function launchReport(run: TMigrationRun, options: TMigrationLaunchOptions, steps: TCourseStep[]) {
  const report: TMigrationLaunchReport = {
    courses: steps.map((step) => step.course),
    failedStudents: steps.flatMap((step) => step.failures),
    options: {
      courseSourceIds: options.courseSourceIds,
      publish: options.publish,
      sendEmail: options.sendEmail,
      sendWebhooks: options.sendWebhooks
    }
  };

  return { report, runReport: { ...(run.report as TMigrationRunReport), launch: report } };
}

/**
 * Launches a finished run: publishes each chosen course when asked, then enrolls its staged students through the core bulk
 * enroll in chunks, with the seat check, a student map row and a chunk checkpoint in each chunk's transaction. Every
 * course is a checkpointed step under the launch's own id, so a retried job skips what already ran. A course that
 * cannot be published enrolls no more students.
 */
export async function runMigrationLaunch(input: { organizationId: string; runId: string; launchId: string }) {
  const queued = await getMigrationRun(input.organizationId, input.runId);
  const parsed = ZMigrationLaunchOptions.safeParse(queued?.launchOptions);
  if (!queued || !parsed.success || parsed.data.launchId !== input.launchId) return queued;
  if (queued.launchStatus !== 'QUEUED' && queued.launchStatus !== 'RUNNING') return queued;

  const options = parsed.data;
  const run = await updateMigrationRun(
    input.organizationId,
    input.runId,
    { launchStatus: 'RUNNING' },
    { fromLaunch: ['QUEUED', 'RUNNING'] }
  );
  if (!run) return null;

  const report = (run.report ?? { courses: [], students: [] }) as TMigrationRunReport;
  const chosen = report.courses.flatMap((course) =>
    course.status === 'committed' && options.courseSourceIds.includes(course.sourceId) ? [course] : []
  );
  const owned = new Set(
    (
      await getOrgCourseGroups(
        run.organizationId,
        chosen.map((course) => course.courseId)
      )
    ).map((course) => course.courseId)
  );

  const steps: TCourseStep[] = [];
  for (const course of chosen) {
    const [row] = owned.has(course.courseId) ? await getCourseById(course.courseId) : [];
    if (!row || row.status === 'DELETED') {
      const error = { code: 'COURSE_NOT_FOUND', message: 'The course no longer exists' };
      const students = stagedFor(report, course.sourceId);
      steps.push({
        course: {
          sourceId: course.sourceId,
          courseId: course.courseId,
          published: false,
          error,
          enrolled: 0,
          invited: 0,
          alreadyEnrolled: 0,
          alreadyInvited: 0,
          failed: students.length
        },
        failures: students.map((student) => ({
          sourceId: student.sourceId,
          email: student.email,
          courseSourceId: course.sourceId,
          reason: error.code
        }))
      });
      continue;
    }

    const publish = options.publish
      ? await publishStep(run, options, {
          courseId: course.courseId,
          sourceId: course.sourceId,
          title: row.title,
          isPublished: Boolean(row.isPublished)
        })
      : { published: Boolean(row.isPublished) };
    if (publish.error) {
      const step = reportFromChunks(
        course,
        stagedFor(report, course.sourceId),
        await listJobStepsByRun(MIGRATION_JOB_DOMAIN, run.id),
        options.launchId,
        'COURSE_NOT_PUBLISHED'
      );
      steps.push({ ...step, course: { ...step.course, error: publish.error } });
      continue;
    }

    const step = await enrollStep(
      run,
      options,
      { sourceId: course.sourceId, courseId: course.courseId, isPaid: Number(row.cost ?? 0) > 0 },
      report
    );
    steps.push({ ...step, course: { ...step.course, published: publish.published } });
  }

  const { report: launch, runReport } = launchReport(run, options, steps);

  return updateMigrationRun(
    run.organizationId,
    run.id,
    { launchStatus: migrationLaunchStatus(launch), launchedAt: new Date().toISOString(), report: runReport },
    { fromLaunch: ['RUNNING'] }
  );
}

/**
 * Called when a launch job has used all its retries. Each course is reported from its checkpoints: its finished step,
 * or else the chunks this launch committed, with every other staged student failed, and whether it was published.
 * PARTIAL if any course was published or enrolled, else FAILED.
 */
export async function finishExhaustedMigrationLaunch(organizationId: string, runId: string, launchId: string) {
  const run = await getMigrationRun(organizationId, runId);
  const parsed = ZMigrationLaunchOptions.safeParse(run?.launchOptions);
  if (!run || !parsed.success || parsed.data.launchId !== launchId) return run;
  if (run.launchStatus !== 'QUEUED' && run.launchStatus !== 'RUNNING') return run;

  const all = await listJobStepsByRun(MIGRATION_JOB_DOMAIN, runId);
  const byKey = new Map(all.map((step) => [step.stepKey, step]));
  const report = (run.report ?? { courses: [], students: [] }) as TMigrationRunReport;
  const steps: TCourseStep[] = [];
  for (const course of report.courses) {
    if (course.status !== 'committed' || !parsed.data.courseSourceIds.includes(course.sourceId)) continue;

    const published = Boolean(
      (byKey.get(publishKey(launchId, course.sourceId))?.result as { published?: boolean } | null)?.published
    );
    const done = byKey.get(courseKey(launchId, course.sourceId));
    const step =
      done?.status === 'completed' && done.result
        ? (done.result as unknown as TCourseStep)
        : published || savedChunkResults(all, launchId, course.sourceId).length > 0
          ? reportFromChunks(course, stagedFor(report, course.sourceId), all, launchId, 'RETRIES_EXHAUSTED')
          : null;
    if (step) steps.push({ ...step, course: { ...step.course, published } });
  }
  const { report: launch, runReport } = launchReport(run, parsed.data, steps);
  const landed = hasLanded(launch.courses);

  return updateMigrationRun(
    organizationId,
    runId,
    { launchStatus: landed ? 'PARTIAL' : 'FAILED', launchedAt: new Date().toISOString(), report: runReport },
    { fromLaunch: ['QUEUED', 'RUNNING'] }
  );
}

/**
 * Ends launches left QUEUED or RUNNING since before `staleBeforeIso` whose job is gone or finished, reported from their
 * checkpoints, so they can be launched again. A launch whose job is still queued, delayed or running is left alone.
 */
export async function reapStalledMigrationLaunches(staleBeforeIso: string): Promise<TMigrationRun[]> {
  const reaped: TMigrationRun[] = [];
  for (const run of await listStaleMigrationRuns(staleBeforeIso, { fromLaunch: ['QUEUED', 'RUNNING'] })) {
    const options = ZMigrationLaunchOptions.safeParse(run.launchOptions);
    if (!options.success) continue;

    const { launchId } = options.data;
    if (!isMigrationJobOver(await getMigrationLaunchJobState(launchId))) continue;

    const finished = await finishExhaustedMigrationLaunch(run.organizationId, run.id, launchId);
    if (finished) reaped.push(finished);
  }

  return reaped;
}
