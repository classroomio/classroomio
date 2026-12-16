import * as z from 'zod';

import { getCourseById, getOrgCourseGroups } from '@cio/db/queries/course';
import { getJobStep, listJobStepsByRun, upsertJobStep } from '@cio/db/queries/jobs';
import {
  getMigrationMemberIdsByEmails,
  getMigrationRun,
  updateMigrationRun,
  upsertMigrationSourceMap
} from '@cio/db/queries/migration';
import type { TMigrationLaunchStatus, TMigrationRun } from '@cio/db/types';

import { AppError } from '@cio/utils/errors';
import { type TJoinTransaction, afterCommit } from '../../utils/join-transaction';
import { CourseBulkEnrollError, runCourseBulkEnroll, type TCourseBulkEnrollResult } from '../course/bulk-enroll';
import { captureCoursePublished, updateCourse } from '../course/course';
import { captureServerEvents } from '../posthog';
import { emitCoursePublishWebhookEvent } from '../webhook/emit';
import { MIGRATION_JOB_DOMAIN, sourceIdDigest, type TMigrationRunReport } from './runner';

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

const stepKey = (launchId: string, part: string) => `launch:${launchId}:${part}`;

/** A known refusal becomes a reported error; anything else is rethrown so the job retries. */
function knownError(error: unknown) {
  if (error instanceof AppError && error.statusCode < 500) return { code: error.code, message: error.message };
  if (error instanceof CourseBulkEnrollError) return { code: error.code, message: error.message };

  throw error;
}

async function publishStep(
  run: TMigrationRun,
  options: TMigrationLaunchOptions,
  courseId: string,
  sourceId: string
): Promise<{ published: boolean; error?: { code: string; message: string } }> {
  const key = stepKey(options.launchId, `publish:${sourceIdDigest(sourceId)}`);
  const done = await getJobStep(MIGRATION_JOB_DOMAIN, run.id, key);
  if (done?.result) return done.result as { published: boolean };

  let outcome: { published: boolean; error?: { code: string; message: string } };
  try {
    const { course, publishChange } = await updateCourse(courseId, { isPublished: true });
    if (publishChange === 'published') {
      captureCoursePublished(course, options.launchedByProfileId, 'import');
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
 * Writes a map row for each student whose row in this chunk now exists, in the chunk's transaction, and queues
 * `learner_enrolled` for the students it enrolled, which runs only once the chunk commits.
 */
async function recordChunk(
  run: TMigrationRun,
  course: { courseId: string; isPaid: boolean },
  sourceIdByEmail: Map<string, string>,
  results: TCourseBulkEnrollResult[],
  join: TJoinTransaction
) {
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

async function enrollStep(
  run: TMigrationRun,
  options: TMigrationLaunchOptions,
  course: { sourceId: string; courseId: string; isPaid: boolean },
  students: TMigrationRunReport['students']
): Promise<TCourseStep> {
  const key = stepKey(options.launchId, `course:${sourceIdDigest(course.sourceId)}`);
  const done = await getJobStep(MIGRATION_JOB_DOMAIN, run.id, key);
  if (done?.status === 'completed' && done.result) return done.result as unknown as TCourseStep;

  const chosen = students.filter(
    (student) => student.status === 'staged' && student.courseSourceIds.includes(course.sourceId)
  );
  const sourceIdByEmail = new Map(chosen.map((student) => [student.email, student.sourceId]));
  const summary: TMigrationLaunchCourse = {
    sourceId: course.sourceId,
    courseId: course.courseId,
    published: false,
    enrolled: 0,
    invited: 0,
    alreadyEnrolled: 0,
    alreadyInvited: 0,
    failed: 0
  };
  const failures: TMigrationLaunchFailure[] = [];

  if (chosen.length > 0) {
    try {
      const outcome = await runCourseBulkEnroll({
        organizationId: run.organizationId,
        actorProfileId: options.launchedByProfileId,
        courseId: course.courseId,
        emails: chosen.map((student) => student.email),
        chunkSize: MIGRATION_LAUNCH_CHUNK_SIZE,
        sendEmail: options.sendEmail,
        sendWebhooks: options.sendWebhooks,
        inChunk: (join, results) => recordChunk(run, course, sourceIdByEmail, results, join)
      });

      summary.enrolled = outcome.enrolled;
      summary.invited = outcome.invited;
      summary.alreadyEnrolled = outcome.alreadyEnrolled;
      summary.alreadyInvited = outcome.alreadyInvited;
      summary.failed = outcome.failed;
      for (const result of outcome.results) {
        if (result.status !== 'failed') continue;
        failures.push({
          sourceId: sourceIdByEmail.get(result.email) ?? '',
          email: result.email,
          courseSourceId: course.sourceId,
          reason: result.reason
        });
      }
    } catch (error) {
      const reason = knownError(error).code;
      summary.failed = chosen.length;
      failures.push(
        ...chosen.map((student) => ({
          sourceId: student.sourceId,
          email: student.email,
          courseSourceId: course.sourceId,
          reason
        }))
      );
    }
  }

  const result: TCourseStep = { course: summary, failures };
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
 * enroll in chunks, with the seat check and a student map row in each chunk's transaction. Every course is a
 * checkpointed step under the launch's own id, so a retried job skips what already ran. A course that cannot be
 * published enrolls nobody.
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
      const students = report.students.filter(
        (student) => student.status === 'staged' && student.courseSourceIds.includes(course.sourceId)
      );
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
      ? await publishStep(run, options, course.courseId, course.sourceId)
      : { published: Boolean(row.isPublished) };
    if (publish.error) {
      const students = report.students.filter(
        (student) => student.status === 'staged' && student.courseSourceIds.includes(course.sourceId)
      );
      steps.push({
        course: {
          sourceId: course.sourceId,
          courseId: course.courseId,
          published: false,
          error: publish.error,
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
          reason: 'COURSE_NOT_PUBLISHED'
        }))
      });
      continue;
    }

    const step = await enrollStep(
      run,
      options,
      { sourceId: course.sourceId, courseId: course.courseId, isPaid: Number(row.cost ?? 0) > 0 },
      report.students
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

/** Called when a launch job has used all its retries: PARTIAL if any course was published or enrolled, else FAILED. */
export async function finishExhaustedMigrationLaunch(organizationId: string, runId: string, launchId: string) {
  const run = await getMigrationRun(organizationId, runId);
  const parsed = ZMigrationLaunchOptions.safeParse(run?.launchOptions);
  if (!run || !parsed.success || parsed.data.launchId !== launchId) return run;
  if (run.launchStatus !== 'QUEUED' && run.launchStatus !== 'RUNNING') return run;

  const all = await listJobStepsByRun(MIGRATION_JOB_DOMAIN, runId);
  const steps = all
    .filter((step) => step.stepKey.startsWith(stepKey(launchId, 'course:')) && step.result)
    .map((step) => step.result as unknown as TCourseStep);
  const published = all.some(
    (step) =>
      step.stepKey.startsWith(stepKey(launchId, 'publish:')) && (step.result as { published?: boolean })?.published
  );
  const { report: launch, runReport } = launchReport(run, parsed.data, steps);
  const landed = published || hasLanded(launch.courses);

  return updateMigrationRun(
    organizationId,
    runId,
    { launchStatus: landed ? 'PARTIAL' : 'FAILED', launchedAt: new Date().toISOString(), report: runReport },
    { fromLaunch: ['QUEUED', 'RUNNING'] }
  );
}
