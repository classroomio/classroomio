import { createHash } from 'node:crypto';

import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertDailyCourseBuildCap } from '@api/services/course-build';
import { publishCourseImportDraftToExistingCourseService } from '@api/services/course-import/course-import';
import { getAppBaseUrl } from '@cio/core/config/dashboard-url';
import { captureServerEvent } from '@cio/core/services/posthog';
import { createCourse, deleteCourse, updateCourse } from '@cio/core/services/course/course';
import { cancelCourseBuild, getCourseBuildSummary, startCourseBuild } from '@cio/core/services/course-builder/build';
import { recordCourseBuildResult } from '@cio/core/services/course-builder/result';
import {
  fillMissingStarterSlots,
  isCourseBuildAvailable,
  isOnboardingAiAvailable,
  runStarterJob
} from '@cio/core/services/onboarding/index';
import {
  archiveUnpublishedStarterDrafts,
  cancelActiveStarterJobs,
  cancelCourseBuildJobBeforeCourses,
  claimPendingStarterJob,
  countStarterJobs,
  createStarterJob,
  discardStarterCourse,
  finishRunningStarterJob,
  getCourseBySeedKey,
  getLatestStarterJob,
  getOnboardingSession,
  getOrganizationById,
  listCourseBuildCourses,
  listStarterDrafts,
  markStarterDraftPublished,
  renameStarterDraft,
  replaceStarterDraftContent,
  setStarterDraftArchived,
  withStarterCoursesLock
} from '@cio/db/queries';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getProfileById } from '@cio/db/queries/auth';
import type { TCourseBuildJob, TCourseImportDraft, TOnboardingStarterJob } from '@cio/db/types';
import { isRedisConfigured, enqueueOnboardingStarterJob } from '@cio/jobs';
import {
  STARTER_BANNER_PATHS,
  STARTER_COURSE_SLOTS,
  STARTER_REGENERATIONS_PER_ORG,
  buildStarterCourseSeedKey,
  type TStarterCourseSlot
} from '@cio/utils/constants/onboarding';
import { ZCourseImportDraftPayload, type TOnboardingStarterInput } from '@cio/utils/validation';
import {
  ONBOARDING_DESCRIPTION_MAX_LENGTH,
  ONBOARDING_DESCRIPTION_MIN_LENGTH,
  normalizeWebsiteUrl,
  type TOnboardingContextMode
} from '@cio/utils/validation/onboarding';
import type { TOnboardingSession } from '@cio/db/types';

import { assertEmailVerified } from './email-verification';
import { phasesFrom, requireOnboardingSession } from './session';

function hashGenerationAnswers(input: TOnboardingStarterInput): string {
  const stable = JSON.stringify({
    firstOutcome: input.firstOutcome,
    contextMode: input.contextMode,
    websiteUrl: input.websiteUrl ?? null,
    description: input.description ?? null,
    jobRole: input.jobRole,
    companySize: input.companySize,
    learningMethod: input.learningMethod,
    locale: input.locale
  });

  return createHash('sha256').update(stable).digest('hex');
}

function hashStarterInput(input: TOnboardingStarterInput, mode: string): string {
  return createHash('sha256')
    .update(`${hashGenerationAnswers(input)}:${mode}`)
    .digest('hex');
}

type GenerationContext = { contextMode: TOnboardingContextMode; websiteUrl?: string; description?: string };

/**
 * Re-checks the saved answers that feed generation, because drafts saved after the business step are not fully
 * validated. Anything that would not pass the business step falls back to no context.
 */
function readGenerationContext(business: TOnboardingSession['business']): GenerationContext {
  if (business.contextMode === 'website') {
    const websiteUrl = business.websiteUrl ? normalizeWebsiteUrl(business.websiteUrl) : null;

    return websiteUrl ? { contextMode: 'website', websiteUrl } : { contextMode: 'none' };
  }

  if (business.contextMode === 'description') {
    const description = business.description?.trim() ?? '';
    const isValid =
      description.length >= ONBOARDING_DESCRIPTION_MIN_LENGTH &&
      description.length <= ONBOARDING_DESCRIPTION_MAX_LENGTH;

    return isValid ? { contextMode: 'description', description } : { contextMode: 'none' };
  }

  return { contextMode: 'none' };
}

/**
 * Hands a website answer to a course build, which reads the site and creates each course when it is ready. The starter
 * job is done once the build is queued, so the user can continue at any time; the build reports its own progress.
 */
async function dispatchWebsiteBuild(job: TOnboardingStarterJob): Promise<void> {
  const claimed = await claimPendingStarterJob(job.id);
  if (!claimed) return;

  const now = new Date().toISOString();
  let buildId: string | null = null;

  try {
    const build = await startCourseBuild(
      {
        organizationId: job.organizationId,
        profileId: job.profileId,
        scope: {
          websiteUrl: job.input.websiteUrl!,
          locale: job.input.locale || 'en',
          answers: {
            firstOutcome: job.input.firstOutcome,
            jobRole: job.input.jobRole,
            companySize: job.input.companySize,
            learningMethod: job.input.learningMethod
          }
        }
      },
      { check: (dbClient) => assertDailyCourseBuildCap(job.organizationId, dbClient) }
    );
    buildId = build.id;
    const completed = await finishRunningStarterJob(job.id, {
      courseBuildJobId: build.id,
      status: 'COMPLETED',
      stage: 'done',
      startedAt: now,
      finishedAt: now
    });
    if (!completed) {
      await cancelCourseBuild(build.id).catch((error: unknown) => {
        console.error('onboarding.starter.handoff_cancel_failed', {
          jobId: job.id,
          buildId: build.id,
          error: String(error)
        });
      });
    }
  } catch (error) {
    console.error('onboarding.starter.course_build_failed', { jobId: job.id, error: String(error) });
    if (buildId) await cancelCourseBuild(buildId).catch(() => undefined);
    await finishRunningStarterJob(job.id, {
      status: 'FAILED',
      stage: 'done',
      finishedAt: now,
      error: { code: 'COURSE_BUILD_NOT_STARTED', message: 'The website build could not be started' }
    });
  }
}

async function dispatchStarterJob(job: TOnboardingStarterJob): Promise<void> {
  if (job.status !== 'PENDING') return;

  if (job.mode === 'website') {
    await dispatchWebsiteBuild(job);

    return;
  }

  if (job.mode === 'sample') {
    await runStarterJob(job.id);

    return;
  }

  if (isRedisConfigured()) {
    try {
      await enqueueOnboardingStarterJob({ jobId: job.id, organizationId: job.organizationId });

      return;
    } catch (error) {
      console.error('onboarding.starter.enqueue_failed', { jobId: job.id, error: String(error) });
    }
  }

  void runStarterJob(job.id).catch((error) => {
    console.error('onboarding.starter.run_failed', { jobId: job.id, error: String(error) });
  });
}

function starterModeOf(generation: GenerationContext): TOnboardingStarterJob['mode'] {
  if (generation.contextMode === 'website' && isCourseBuildAvailable() && isRedisConfigured()) return 'website';

  return isOnboardingAiAvailable() && generation.contextMode !== 'none' ? 'ai' : 'sample';
}

async function buildStarterInput(organizationId: string, profileId: string) {
  const [session, organization, profile] = await Promise.all([
    getOnboardingSession(profileId),
    getOrganizationById(organizationId),
    getProfileById(profileId)
  ]);

  if (!session || !organization || !profile) {
    throw new AppError('Onboarding session not found', ErrorCodes.ONBOARDING_SESSION_NOT_FOUND, 404);
  }

  const business = session.business;
  const generation = readGenerationContext(business);
  const mode = starterModeOf(generation);

  const input: TOnboardingStarterInput = {
    productName: (session.brand.productName || organization.name).slice(0, 80),
    firstOutcome: business.firstOutcome ?? 'onboard-customers',
    contextMode: generation.contextMode,
    websiteUrl: generation.websiteUrl,
    description: generation.description,
    jobRole: business.jobRole ?? '',
    companySize: business.companySize ?? '',
    learningMethod: business.learningMethod ?? '',
    locale: profile.locale ?? 'en'
  };

  return { input, mode };
}

/**
 * Creates the starter-course job for a new organization and starts it. Sample jobs finish before this returns;
 * AI jobs run on the worker, or in this process when no queue is configured.
 */
export async function startStarterJob(params: { organizationId: string; profileId: string }) {
  const { organizationId, profileId } = params;
  await assertEmailVerified(profileId);

  const { input, mode } = await buildStarterInput(organizationId, profileId);

  const job = await createStarterJob({
    organizationId,
    profileId,
    mode,
    input,
    inputHash: hashStarterInput(input, mode)
  });

  await dispatchStarterJob(job);

  return job;
}

function toDraftSummary(row: TCourseImportDraft) {
  const payload = ZCourseImportDraftPayload.parse(row.draft);
  const onboarding = (row.summary as { onboarding?: { slot: TStarterCourseSlot; origin: 'ai' | 'sample' } }).onboarding;
  const slot: TStarterCourseSlot = onboarding?.slot ?? 'getting-started';

  return {
    slot,
    title: row.title,
    description: payload.course.description,
    origin: onboarding?.origin ?? ('sample' as const),
    status: row.status,
    sectionCount: payload.sections.length,
    lessonCount: payload.lessons.length,
    bannerPath: STARTER_BANNER_PATHS[slot]
  };
}

async function requireStarterContext(profileId: string, allowed: Parameters<typeof requireOnboardingSession>[1]) {
  const session = await requireOnboardingSession(profileId, allowed);
  if (!session.organizationId) {
    throw new AppError('Workspace not created yet', ErrorCodes.ONBOARDING_PHASE_MISMATCH, 409);
  }

  const job = await getLatestStarterJob(session.organizationId);
  if (!job) {
    throw new AppError('Starter courses not found', ErrorCodes.ONBOARDING_STARTER_NOT_FOUND, 404);
  }

  return { session, organizationId: session.organizationId, job };
}

async function listSortedDraftSummaries(organizationId: string, jobId: string) {
  const rows = await listStarterDrafts(organizationId, jobId);

  return rows
    .map(toDraftSummary)
    .sort((left, right) => STARTER_COURSE_SLOTS.indexOf(left.slot) - STARTER_COURSE_SLOTS.indexOf(right.slot));
}

/**
 * Status of the latest starter job and the drafts it has produced so far.
 */
export async function getStarterStatus(profileId: string) {
  const { organizationId, job } = await requireStarterContext(profileId, phasesFrom('workspace'));
  const [drafts, jobCount, current, build] = await Promise.all([
    listSortedDraftSummaries(organizationId, job.id),
    countStarterJobs(organizationId),
    buildStarterInput(organizationId, profileId),
    job.courseBuildJobId ? getCourseBuildSummary(job.courseBuildJobId) : null
  ]);
  const hasChangedAnswers = hashGenerationAnswers(current.input) !== hashGenerationAnswers(job.input);

  return {
    jobId: job.id,
    status: job.status,
    stage: job.stage,
    mode: job.mode,
    startedAt: job.startedAt,
    createdAt: job.createdAt,
    warning: job.extraction?.warning ?? null,
    drafts,
    build,
    hasChangedAnswers,
    regenerationsLeft: Math.max(0, STARTER_REGENERATIONS_PER_ORG - (jobCount - 1))
  };
}

/** Whether the website build behind a starter job has already created a course in the organisation. */
async function hasBuiltCourses(courseBuildJobId: string | null): Promise<boolean> {
  if (!courseBuildJobId) return false;

  const build = await getCourseBuildSummary(courseBuildJobId);

  return Boolean(build?.courses.some((course) => course.status === 'READY' && course.courseId));
}

function coursesAlreadyCreated(): AppError {
  return new AppError('Starter courses were already created', ErrorCodes.ONBOARDING_PHASE_MISMATCH, 409);
}

/**
 * Stops the website build behind `job` so it creates no further course, in the transaction that replaces the job: the
 * build's row lock covers the check for a course it already created and the cancel, so a course that becomes ready
 * meanwhile refuses the cancel and rolls the replacement back. Throws when the build created a course already.
 */
async function stopWebsiteBuildBeforeFirstCourse(
  job: TOnboardingStarterJob,
  tx: DbOrTxClient
): Promise<{ courseBuildJobId: string; endedStage: TCourseBuildJob['stage'] | null } | null> {
  const courseBuildJobId = job.courseBuildJobId;
  if (!courseBuildJobId) return null;

  const canceled = await cancelCourseBuildJobBeforeCourses(courseBuildJobId, tx);
  if (canceled.status === 'courses-created') throw coursesAlreadyCreated();

  return { courseBuildJobId, endedStage: canceled.status === 'canceled' ? canceled.job.endedStage : null };
}

/**
 * Deletes one workspace course a starter cleanup removes, an already-deleted course counting as gone. Returns whether
 * the course is confirmed gone, logging a failure for the next attempt.
 */
async function removeWorkspaceCourse(courseId: string): Promise<boolean> {
  try {
    await deleteCourse(courseId);

    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === ErrorCodes.COURSE_NOT_FOUND) return true;

    console.error('onboarding.starter.orphan_delete_failed', { courseId, error: String(error) });

    return false;
  }
}

/**
 * Deletes the workspace courses an ended build left unfinished. Throws a retryable error when one remains, so a
 * regeneration never starts another build while the old course is still in the workspace.
 */
async function discardUnfinishedBuildCourses(courseBuildJobId: string): Promise<void> {
  const remaining: string[] = [];
  for (const course of await listCourseBuildCourses(courseBuildJobId)) {
    if (!course.courseId || course.status === 'READY') continue;
    if (!(await removeWorkspaceCourse(course.courseId))) remaining.push(course.courseId);
  }

  if (remaining.length > 0) {
    throw new AppError('Your earlier starter courses are still being cleaned up. Try again.', ErrorCodes.CONFLICT, 409);
  }
}

interface StarterReplacement {
  /** The stopped build whose ended-stage result still has to be recorded, when it ended in a stage. */
  endedBuild: { courseBuildJobId: string; endedStage: TCourseBuildJob['stage'] } | null;
  /** Why the stopped build's unfinished courses could not be cleaned up, when they could not. */
  cleanupError: unknown;
}

async function replaceStarterJob(profileId: string): Promise<StarterReplacement> {
  const { organizationId, job } = await requireStarterContext(profileId, ['customise']);
  const { input, mode } = await buildStarterInput(organizationId, profileId);

  if (job.mode === 'sample' && mode === 'sample') {
    throw new AppError('Sample courses cannot be regenerated', ErrorCodes.ONBOARDING_NOT_AVAILABLE, 409);
  }

  const drafts = await listStarterDrafts(organizationId, job.id);
  if (drafts.some((draft) => draft.status === 'PUBLISHED')) throw coursesAlreadyCreated();

  const jobCount = await countStarterJobs(organizationId);
  if (jobCount - 1 >= STARTER_REGENERATIONS_PER_ORG) {
    throw new AppError('Regeneration limit reached', ErrorCodes.ONBOARDING_REGENERATE_LIMIT, 429);
  }

  if (job.courseBuildJobId && (await hasBuiltCourses(job.courseBuildJobId))) throw coursesAlreadyCreated();

  const { nextJob, stopped } = await db.transaction(async (tx) => {
    const stopped = await stopWebsiteBuildBeforeFirstCourse(job, tx);
    await cancelActiveStarterJobs(organizationId, tx);
    await archiveUnpublishedStarterDrafts(organizationId, job.id, tx);

    const created = await createStarterJob(
      {
        organizationId,
        profileId,
        mode,
        input,
        inputHash: hashStarterInput(input, `${mode}:${jobCount}`)
      },
      tx
    );

    return { nextJob: created, stopped };
  });

  let cleanupError: unknown = null;
  if (stopped) {
    try {
      await discardUnfinishedBuildCourses(stopped.courseBuildJobId);
    } catch (error) {
      await cancelActiveStarterJobs(organizationId).catch(() => undefined);
      cleanupError = error;
    }
  }

  if (!cleanupError) {
    await dispatchStarterJob(nextJob);

    captureServerEvent({
      event: 'onboarding_starter_regenerated',
      distinctId: profileId,
      orgId: organizationId,
      properties: {
        mode,
        regenerations_used: jobCount,
        answers_changed: hashGenerationAnswers(input) !== hashGenerationAnswers(job.input)
      }
    });
  }

  const endedBuild = stopped?.endedStage
    ? { courseBuildJobId: stopped.courseBuildJobId, endedStage: stopped.endedStage }
    : null;

  return { endedBuild, cleanupError };
}

/**
 * Replaces the current drafts with a fresh set built from the current answers. Allowed a limited number of times,
 * only before any starter course exists (from drafts or from the website build), and not when both the old and the
 * new job are sample jobs, because they would produce the same content. Runs under the organisation's starter-courses
 * lock, so two requests at once regenerate one after the other. The stopped build's result is recorded after the lock
 * is released: recording takes the same single-connection lock pool, so doing it under the lock would wait on the lock
 * it is already holding.
 */
export async function regenerateStarterCourses(profileId: string) {
  await assertEmailVerified(profileId);

  const { organizationId } = await requireStarterContext(profileId, ['customise']);

  const { endedBuild, cleanupError } = await withStarterCoursesLock(organizationId, () => replaceStarterJob(profileId));

  if (endedBuild) await recordCourseBuildResult(endedBuild.courseBuildJobId, endedBuild.endedStage);

  if (cleanupError) throw cleanupError;

  return getStarterStatus(profileId);
}

async function requireDraftBySlot(profileId: string, slot: TStarterCourseSlot) {
  const context = await requireStarterContext(profileId, ['customise']);
  const rows = await listStarterDrafts(context.organizationId, context.job.id);
  const row = rows.find((candidate) => toDraftSummary(candidate).slot === slot);

  if (!row) {
    throw new AppError('Starter course not found', ErrorCodes.ONBOARDING_STARTER_NOT_FOUND, 404);
  }

  return { ...context, row };
}

function assertDraftNotCreated(row: TCourseImportDraft): void {
  if (row.status === 'PUBLISHED') {
    throw new AppError(
      'This course was already created. Manage it from the Courses page.',
      ErrorCodes.ONBOARDING_PHASE_MISMATCH,
      409
    );
  }
}

export async function renameStarterCourse(profileId: string, slot: TStarterCourseSlot, title: string) {
  const { organizationId, row } = await requireDraftBySlot(profileId, slot);

  const renamed = await db.transaction(async (tx) => {
    const draft = await renameStarterDraft(organizationId, row.id, title, tx);
    if (!draft) return null;

    if (draft.publishedCourseId) {
      await updateCourse(draft.publishedCourseId, { title }, tx);
    }

    return draft;
  });
  if (!renamed) throw new AppError('Starter course not found', ErrorCodes.ONBOARDING_STARTER_NOT_FOUND, 404);

  return toDraftSummary(renamed);
}

export async function removeStarterCourse(profileId: string, slot: TStarterCourseSlot) {
  const { organizationId } = await requireStarterContext(profileId, ['customise']);

  return withStarterCoursesLock(organizationId, async () => {
    const { row } = await requireDraftBySlot(profileId, slot);
    assertDraftNotCreated(row);

    const archived = await setStarterDraftArchived(organizationId, row.id, true);
    if (!archived) throw new AppError('Starter course not found', ErrorCodes.ONBOARDING_STARTER_NOT_FOUND, 404);

    return toDraftSummary(archived);
  });
}

export async function restoreStarterCourse(profileId: string, slot: TStarterCourseSlot) {
  const { organizationId } = await requireStarterContext(profileId, ['customise']);

  return withStarterCoursesLock(organizationId, async () => {
    const { row } = await requireDraftBySlot(profileId, slot);
    assertDraftNotCreated(row);

    const restored = await setStarterDraftArchived(organizationId, row.id, false);
    if (!restored) throw new AppError('Starter course not found', ErrorCodes.ONBOARDING_STARTER_NOT_FOUND, 404);

    return toDraftSummary(restored);
  });
}

async function createStarterCourse(params: {
  organizationId: string;
  profileId: string;
  draft: TCourseImportDraft;
  slot: TStarterCourseSlot;
  seedKey: string;
}): Promise<string> {
  const { organizationId, profileId, draft, slot, seedKey } = params;
  const payload = ZCourseImportDraftPayload.parse(draft.draft);

  const bannerImage = `${getAppBaseUrl()}${STARTER_BANNER_PATHS[slot]}`;
  let courseId: string;

  try {
    const { course } = await createCourse(
      profileId,
      {
        title: draft.title,
        description: payload.course.description,
        type: 'SELF_PACED',
        organizationId,
        bannerImage,
        seedKey
      },
      'onboarding'
    );
    courseId = course.id;
  } catch (error) {
    const concurrentCourse = await getCourseBySeedKey(seedKey);
    if (!concurrentCourse) throw error;

    await markStarterDraftPublished(draft.id, concurrentCourse.id);

    return concurrentCourse.id;
  }

  try {
    await publishCourseImportDraftToExistingCourseService(organizationId, draft.id, {
      courseId,
      syncMode: 'merge',
      title: draft.title,
      description: payload.course.description
    });
  } catch (error) {
    await discardStarterCourse(courseId);

    throw error;
  }

  await markStarterDraftPublished(draft.id, courseId);

  return courseId;
}

const MIN_RENAMEABLE_PRODUCT_NAME_LENGTH = 3;

const PLAIN_TEXT_KEYS = new Set(['title', 'description']);
const HTML_TEXT_KEYS = new Set(['content']);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wholeWordReplacer(previousName: string, nextName: string): (text: string) => string {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(previousName)}(?![\\p{L}\\p{N}])`, 'gu');

  return (text) => text.replace(pattern, () => nextName);
}

function renameInHtmlText(html: string, rename: (text: string) => string): string {
  return html
    .split(/(<[^>]*>)/g)
    .map((part, index) => (index % 2 === 0 ? rename(part) : part))
    .join('');
}

function renameInTextFields(
  value: unknown,
  key: string | null,
  rename: { plain: (text: string) => string; html: (text: string) => string }
): unknown {
  if (typeof value === 'string') {
    if (key && HTML_TEXT_KEYS.has(key)) return rename.html(value);

    return key && PLAIN_TEXT_KEYS.has(key) ? rename.plain(value) : value;
  }
  if (Array.isArray(value)) return value.map((item) => renameInTextFields(item, key, rename));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entry]) => [entryKey, renameInTextFields(entry, entryKey, rename)])
    );
  }

  return value;
}

/**
 * Swaps the product name a job was drafted with for the current one, as a whole word, in a draft's title and the
 * titles, descriptions and lesson HTML of its payload. Returns null when nothing changes or the old name is too short
 * to replace safely. Only used when the product name is the workspace name, so renaming the workspace later carries
 * into the starter courses.
 */
export function renameProductInDraft(
  draft: Pick<TCourseImportDraft, 'title' | 'draft'>,
  previousName: string,
  nextName: string
): { title: string; draft: TCourseImportDraft['draft'] } | null {
  if (previousName === nextName || previousName.trim().length < MIN_RENAMEABLE_PRODUCT_NAME_LENGTH) return null;

  const rename = {
    plain: wholeWordReplacer(previousName, nextName),
    html: (html: string) =>
      renameInHtmlText(html, wholeWordReplacer(escapeHtmlText(previousName), escapeHtmlText(nextName)))
  };
  const title = rename.plain(draft.title);
  const renamedPayload = renameInTextFields(draft.draft, null, rename) as TCourseImportDraft['draft'];

  if (title === draft.title && JSON.stringify(renamedPayload) === JSON.stringify(draft.draft)) return null;

  return { title, draft: renamedPayload };
}

async function syncProductNameInDrafts(
  organizationId: string,
  job: TOnboardingStarterJob,
  drafts: TCourseImportDraft[]
): Promise<TCourseImportDraft[]> {
  const [session, organization] = await Promise.all([
    getOnboardingSession(job.profileId),
    getOrganizationById(organizationId)
  ]);
  if (!organization || session?.brand.productName) return drafts;

  const currentProductName = organization.name.slice(0, 80);
  const synced: TCourseImportDraft[] = [];

  for (const draft of drafts) {
    const renamed =
      draft.status === 'PUBLISHED' ? null : renameProductInDraft(draft, job.input.productName, currentProductName);
    const updated = renamed ? await replaceStarterDraftContent(organizationId, draft.id, renamed) : null;

    synced.push(updated ?? draft);
  }

  return synced;
}

/**
 * Creates one unpublished course per live starter draft and returns their ids, under the organisation's
 * starter-courses lock. Safe to call twice: a draft that already has a course is skipped. A course found by its seed
 * key while its draft is still unpublished is one an interrupted import left halfway, since a fully imported draft is
 * published by that import itself, so the draft is applied to that course again, replacing its content, and linked
 * only once the whole import returns. If a course fails halfway it is deleted, so a retry starts that slot again from
 * scratch.
 */
export async function applyStarterDrafts(organizationId: string, profileId: string): Promise<string[]> {
  return withStarterCoursesLock(organizationId, () => createStarterCourses(organizationId, profileId));
}

async function createStarterCourses(organizationId: string, profileId: string): Promise<string[]> {
  const job = await getLatestStarterJob(organizationId);
  if (!job) return [];

  if (job.status === 'PENDING' || job.status === 'RUNNING') {
    await cancelActiveStarterJobs(organizationId);
    await fillMissingStarterSlots(job.id);
  }

  let drafts = await listStarterDrafts(organizationId, job.id);
  if (
    job.status !== 'PENDING' &&
    job.status !== 'RUNNING' &&
    !job.courseBuildJobId &&
    !drafts.some((draft) => draft.status !== 'ARCHIVED')
  ) {
    await fillMissingStarterSlots(job.id);
    drafts = await listStarterDrafts(organizationId, job.id);
  }

  const synced = await syncProductNameInDrafts(organizationId, job, drafts);
  const courseIds: string[] = [];

  for (const draft of synced) {
    if (draft.status === 'ARCHIVED') continue;

    try {
      if (draft.publishedCourseId) {
        courseIds.push(draft.publishedCourseId);
        continue;
      }

      const { slot, description } = toDraftSummary(draft);
      const seedKey = buildStarterCourseSeedKey(organizationId, slot);
      const unlinkedCourse = await getCourseBySeedKey(seedKey);

      if (unlinkedCourse) {
        await publishCourseImportDraftToExistingCourseService(organizationId, draft.id, {
          courseId: unlinkedCourse.id,
          syncMode: 'replace',
          title: draft.title,
          description
        });

        courseIds.push(unlinkedCourse.id);
        continue;
      }

      courseIds.push(await createStarterCourse({ organizationId, profileId, draft, slot, seedKey }));
    } catch (error) {
      console.error('onboarding.starter.apply_failed', { organizationId, draftId: draft.id, error: String(error) });

      throw new AppError('Could not create your starter courses', ErrorCodes.ONBOARDING_STARTER_APPLY_FAILED, 500);
    }
  }

  return courseIds;
}
