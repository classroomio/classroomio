import {
  affordablePlans,
  courseBriefs,
  courseCostEstimateUsd,
  buildReport,
  coursePackage,
  discoverSources,
  ENGLISH_PACKAGE_LABELS,
  finishStage,
  packageLabels,
  planStage,
  prepareCorpus,
  readStage,
  RoutedClient,
  storedImages,
  cardSource,
  understandStage,
  writeStage,
  writerSourceChars,
  type Corpus,
  type CoursePlan,
  type DiscoveredSource,
  type DiscoveryFetcher,
  type FinishedCourse,
  type PageCard,
  type PageMedia,
  type PageRenderer,
  type PreparedCorpus,
  type ReadSourceStage,
  type SourceMap,
  type SourceOutcome,
  type SourcePage,
  type Understanding,
  type UsageEntry,
  type WrittenCourse,
  type BudgetReservations
} from '@cio/course-builder';
import type { CompletenessReport } from '@cio/course-builder';
import type { CourseBuildTokenTotals } from '@cio/db/types';
import {
  addCourseBuildJobCost,
  cancelCourseBuildJob,
  claimCourseBuildJob,
  claimCourseBuildPageTheme,
  findOrganizationPageTheme,
  countUnfinishedCourseBuildSources,
  holdCourseBuildBudget,
  createCourseBuildCourses,
  createCourseBuildJob,
  createCourseBuildSources,
  failPendingCourseBuildJob,
  getCourseBuildCourseById,
  getCourseBuildJobById,
  getCourseBuildMainPageLocale,
  getCourseBuildResultByJobId,
  getCourseBuildSourceById,
  getLatestCourseBuildJob,
  hasActiveCourseBuildJob,
  incrementCourseBuildSectionsWritten,
  listCourseBuildCourses,
  listCourseBuildPages,
  getCourseBuildStarterMode,
  listCourseBuildSources,
  releaseCourseBuildHold,
  releaseCourseBuildReservations,
  replaceCourseBuildSourcePages,
  reserveCourseBuildBudget,
  setCourseBuildPageCards,
  setCourseBuildPageTheme,
  setCourseBuildPageThemeIfUnset,
  settleCourseBuildBudget,
  touchCourseBuildJob,
  updateCourseBuildCourse,
  updateCourseBuildJob,
  updateCourseBuildSource,
  updateRunningCourseBuildJob,
  withCourseBuildStartLock,
  withRunningCourseBuildJob
} from '@cio/db/queries/course-build';
import type { DbOrTxClient } from '@cio/db/drizzle';
import { getProfileById } from '@cio/db/queries/auth';
import { getOrganizationById } from '@cio/db/queries/organization';
import type { TCourseBuildCourse, TCourseBuildJob, TCourseBuildSource } from '@cio/db/types';
import { enqueueCourseBuildStage, enqueueEmailSend, type TCourseBuildQueueStage } from '@cio/jobs';
import {
  ZCourseBuildScope,
  type TCourseBuildScope,
  type TCourseBuildScopeInput
} from '@cio/utils/validation/course-build';

import {
  COURSE_BUILD_PRODUCT_SITE_PAGES_WITHOUT_DOCS,
  type TCourseBuildCourseBasis
} from '@cio/utils/constants/course-build';
import type { TCreatedVia } from '@cio/utils/constants/created-via';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { getAppBaseUrl } from '../../config/dashboard-url';
import { recordTokenUsage } from '../agent/usage';
import { courseBuilderBlockCatalogue, packageCourseHasPages } from './export';
import {
  DEFAULT_PAGE_THEME,
  designPageTheme,
  PAGE_CONTRACT_VERSION,
  PAGE_THEME_MAX_USD,
  pageBrandTokens,
  pageTokensHash,
  ZStoredPageTheme,
  type TPageThemeStyle,
  type TStoredPageTheme,
  type TVerifyPageTheme
} from './html-pages';
import { captionsProviderFor, extractPdfText } from './read-media';
import {
  createLastResortCourse,
  discoveryStopReason,
  isCourseBasis,
  isLastResortReason,
  lastResortReasonOf,
  resumeLastResortCourse,
  type LastResortRequest
} from './last-resort';
import { discardBuiltCourse, publishPackageCourse } from './publish';
import { courseCostUsd, recordCourseBuildResult, refreshEndedCourseBuildResult } from './result';

/** What the host gives a build: network access, an optional browser, image storage and the Claude key. */
export interface CourseBuildHost {
  apiKey: string;
  fetcher: DiscoveryFetcher;
  renderer?: PageRenderer | null;
  /**
   * Copies an image into the host's storage, under the organisation, and returns the stored URL. With it, an image that
   * could not be copied is left out of the course; without it, images link to the source site.
   */
  captureImage?: (imageUrl: string, organizationId: string) => Promise<string | null>;
  /**
   * Runs the page harness on a theme in the host's browser. Absent when there is no browser; every page then uses the
   * default theme, and the job records `no-browser`.
   */
  verifyPageTheme?: TVerifyPageTheme;
}

/** `ai_token_usage.course_id` is NOT NULL but carries no FK; build stages have no course yet. */
const UNATTRIBUTED_COURSE_ID = '00000000-0000-0000-0000-000000000000';
const PROGRESS_WRITE_MS = 5_000;
/**
 * A source is read against a clock, so a site that answers slowly or throttles us costs a partial source instead of a
 * build that never ends: the page budget is what the read may use, at a few seconds a page, up to a ceiling.
 */
const READ_BASE_BUDGET_MS = 60_000;
const READ_PAGE_BUDGET_MS = 6_000;
const READ_MAX_BUDGET_MS = 20 * 60_000;
const READ_ABORT_GRACE_MS = 30_000;
/** How often a read checks that its build is still running, so a cancel or a reap stops it. */
const READ_STATUS_POLL_MS = 15_000;
/** How often a source's cards check that the build is running and its gate has not failed, so either stops them. */
const CARD_STATUS_POLL_MS = 2_000;
/** How often a running stage marks its build alive; the reaper closes a build only after many beats were missed. */
const COURSE_BUILD_HEARTBEAT_MS = 60_000;
/**
 * A stage still running after this long has hung: it stops marking its build alive, so the reaper can close it and the
 * organisation can start another build. The longest legitimate stage is a read, capped at `READ_MAX_BUDGET_MS` plus
 * its grace, so 45 minutes leaves twice that.
 */
const COURSE_BUILD_HEARTBEAT_LIMIT_MS = 45 * 60_000;
/** Cards in flight at once for one source; several sources are carded at the same time. */
const SOURCE_CARD_CONCURRENCY = 48;
/**
 * A page theme claim older than this was left by an export that died, and another export takes it over. Designing
 * takes about a minute and at most three requests and harness runs, so a live claim never gets this old; an export
 * waiting on another's claim waits at most this long, far inside `COURSE_BUILD_HEARTBEAT_LIMIT_MS`.
 */
const PAGE_THEME_CLAIM_STALE_MS = 10 * 60_000;
const PAGE_THEME_POLL_MS = 3_000;
/** Courses still to be written or checked: their estimates are spent before a page theme may use the budget. */
const UNWRITTEN_COURSE_STATUSES: readonly string[] = ['PLANNED', 'WRITING', 'CHECKING'];

type StoredSourceMap = Omit<SourceMap, 'sources'>;

function errorOf(error: unknown): { code: string; message: string } {
  return {
    code: error instanceof Error ? error.name : 'Error',
    message: error instanceof Error ? error.message : String(error)
  };
}

function scopeOf(job: TCourseBuildJob): TCourseBuildScope {
  return ZCourseBuildScope.parse(job.scope);
}

async function runningJob(jobId: string): Promise<TCourseBuildJob | null> {
  const job = await getCourseBuildJobById(jobId);

  return job?.status === 'RUNNING' ? job : null;
}

async function enqueue(
  stage: TCourseBuildQueueStage,
  job: TCourseBuildJob,
  item: { sourceId?: string; courseBuildCourseId?: string } = {}
) {
  await enqueueCourseBuildStage(stage, { jobId: job.id, organizationId: job.organizationId, ...item });
}

/** What a stage works on, as its queue job names it. */
interface StageItem {
  sourceId?: string;
  courseBuildCourseId?: string;
  pageTheme?: boolean;
}

/**
 * Who holds a stage's share of the build's reserved budget: its source, its course, the page theme, or the build itself
 * for discover, understand and plan. A holder's stages never run at once, so a restarted stage frees exactly what its
 * last attempt left reserved.
 */
function reservationHolder(item: StageItem): string {
  if (item.sourceId) return `source:${item.sourceId}`;
  if (item.courseBuildCourseId) return `course:${item.courseBuildCourseId}`;
  if (item.pageTheme) return 'theme';

  return 'build';
}

/** Who holds the visuals of a course's write stage, apart from the reservations its own requests take. */
function visualsHolder(item: StageItem): string {
  return `visuals:${reservationHolder(item)}`;
}

/**
 * The build's budget, reserved on its job row, so every stage in every worker spends within it together. A request
 * that settles after the build ended also brings its cost into the build's recorded result.
 */
function buildReservations(job: TCourseBuildJob, item: StageItem): BudgetReservations {
  const limitUsd = scopeOf(job).budgetUsd;
  const holder = reservationHolder(item);

  return {
    reserve: (amountUsd) => reserveCourseBuildBudget(job.id, holder, amountUsd, limitUsd),
    settle: async (reservedUsd, costUsd) => {
      await settleCourseBuildBudget(job.id, holder, reservedUsd, costUsd);
      await refreshEndedCourseBuildResult(job.id);
    }
  };
}

/** A model client for one stage, reserving every request against the budget the whole build shares. */
function stageClient(host: CourseBuildHost, job: TCourseBuildJob, item: StageItem): RoutedClient {
  const limitUsd = scopeOf(job).budgetUsd;
  const reservations = buildReservations(job, item);

  return new RoutedClient({
    apiKey: host.apiKey,
    budget: { limitUsd, spentUsd: job.costUsd, reservations }
  });
}

/**
 * Runs one queued stage of a build. It first frees the budget an earlier attempt of the stage left reserved when its
 * worker died, then marks the build alive every `COURSE_BUILD_HEARTBEAT_MS` while the stage works, straight on the job
 * row, so a stage waiting on one long model call is not taken for a dead one. A stage still running after
 * `COURSE_BUILD_HEARTBEAT_LIMIT_MS` has hung, and stops marking the build alive.
 */
export async function withCourseBuildStage<Result>(
  payload: StageItem & { jobId: string },
  run: () => Promise<Result>
): Promise<Result> {
  await releaseCourseBuildReservations(payload.jobId, reservationHolder(payload));
  await releaseCourseBuildReservations(payload.jobId, visualsHolder(payload));

  const startedAt = Date.now();
  const heartbeat = setInterval(() => {
    if (Date.now() - startedAt >= COURSE_BUILD_HEARTBEAT_LIMIT_MS) {
      clearInterval(heartbeat);
      return;
    }

    void touchCourseBuildJob(payload.jobId).catch((error: unknown) =>
      console.error('course-build.heartbeat_failed', { jobId: payload.jobId, error: String(error) })
    );
  }, COURSE_BUILD_HEARTBEAT_MS);
  heartbeat.unref?.();

  try {
    return await run();
  } finally {
    clearInterval(heartbeat);
  }
}

/** The tokens a stage's requests used, per role, as the job accumulates them under `<stage>:<role>`. */
function usageOf(entries: UsageEntry[], client: RoutedClient | null): Record<string, CourseBuildTokenTotals> {
  const usage: Record<string, CourseBuildTokenTotals> = {};
  for (const entry of entries) {
    const row = (usage[entry.role] ??= {
      requests: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0
    });
    row.requests += 1;
    row.inputTokens += entry.inputTokens;
    row.cacheReadTokens += entry.cacheReadTokens;
    row.cacheWriteTokens += entry.cacheWrite5mTokens + entry.cacheWrite1hTokens;
    row.outputTokens += entry.outputTokens;
    if (client && entry.model !== client.modelFor(entry.role).model) {
      row.fallbackRequests = (row.fallbackRequests ?? 0) + 1;
    }
  }

  return usage;
}

/**
 * Records one stage run's spend by role on the job and in `ai_token_usage`, and in the build's result when the build
 * already ended; its total was added request by request as each settled its reservation. Build usage is recorded but never counts toward the organisation's AI balance
 * (`prd/course-builder/README.md` §8).
 */
async function recordSpend(job: TCourseBuildJob, stage: string, startedAt: number, client: RoutedClient | null) {
  const entries = client?.ledger.entries ?? [];
  const byRole = Object.fromEntries(
    Object.entries(client?.ledger.byRole() ?? {}).map(([role, row]) => [role, row.costUsd])
  );
  const usageByRole = usageOf(entries, client);
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  await addCourseBuildJobCost(job.id, stage, { byRole, seconds, usageByRole });
  await refreshEndedCourseBuildResult(job.id);

  const byModel = new Map<string, { promptTokens: number; completionTokens: number }>();
  for (const entry of entries) {
    const row = byModel.get(entry.model) ?? { promptTokens: 0, completionTokens: 0 };
    row.promptTokens += entry.inputTokens + entry.cacheWrite5mTokens + entry.cacheWrite1hTokens + entry.cacheReadTokens;
    row.completionTokens += entry.outputTokens;
    byModel.set(entry.model, row);
  }
  for (const [model, tokens] of byModel) {
    const usage = { ...tokens, totalTokens: tokens.promptTokens + tokens.completionTokens };
    try {
      await recordTokenUsage(job.organizationId, job.profileId, UNATTRIBUTED_COURSE_ID, usage, model, {
        countsTowardBalance: false
      });
    } catch (error) {
      console.error('course-build.usage_record_failed', { jobId: job.id, stage, error: String(error) });
    }
  }
}

/**
 * Runs one stage's work and records its spend and time, whether it finished or threw. When the work threw, a failure to
 * record its spend is logged and the work's error is the one thrown, so the worker still sees why the stage failed.
 */
async function withSpend<Result>(
  job: TCourseBuildJob,
  stage: string,
  client: RoutedClient | null,
  run: () => Promise<Result>
): Promise<Result> {
  const startedAt = Date.now();
  let result: Result;
  try {
    result = await run();
  } catch (error) {
    await recordSpend(job, stage, startedAt, client).catch((spendError: unknown) =>
      console.error('course-build.spend_record_failed', { jobId: job.id, stage, error: String(spendError) })
    );
    throw error;
  }
  await recordSpend(job, stage, startedAt, client);

  return result;
}

/** The sources `isLoaded` accepts, with their pages; by default every source read and carded. */
async function loadReads(
  jobId: string,
  isLoaded: (source: TCourseBuildSource) => boolean = (source) => source.status === 'READ'
): Promise<ReadSourceStage[]> {
  const [sources, pages] = await Promise.all([listCourseBuildSources(jobId), listCourseBuildPages(jobId)]);

  return sources.filter(isLoaded).map((source) => {
    const own = pages.filter((page) => page.sourceId === source.id);
    const media: Record<string, PageMedia> = {};
    for (const row of own) {
      const page = row.page as unknown as SourcePage;
      if (row.media) media[page.id] = row.media as unknown as PageMedia;
    }

    return {
      source: source.source as unknown as DiscoveredSource,
      outcome: source.outcome as SourceOutcome,
      pages: own.map((row) => row.page as unknown as SourcePage),
      media,
      completeness: source.completeness as unknown as CompletenessReport,
      readAt: source.readAt ?? source.updatedAt
    };
  });
}

function fetchedAtOf(reads: ReadSourceStage[]): string {
  return reads.map((entry) => entry.readAt).sort()[0] ?? new Date().toISOString();
}

async function loadUnderstanding(job: TCourseBuildJob): Promise<Understanding> {
  const pages = await listCourseBuildPages(job.id);
  const stored = (job.understanding ?? {}) as unknown as Omit<Understanding, 'cards'>;
  const cards = pages.flatMap((row) => (row.card ? [row.card as unknown as PageCard] : []));

  return {
    cards,
    cardFailures: stored.cardFailures ?? [],
    glossary: stored.glossary ?? [],
    aliasConflicts: stored.aliasConflicts ?? []
  };
}

/** Courses of a build started from onboarding record `onboarding`; every other build was started from the dashboard. */
async function createdViaOf(jobId: string): Promise<TCreatedVia> {
  return (await getCourseBuildStarterMode(jobId)) ? 'onboarding' : 'dashboard';
}

/**
 * Ends a running build, reading the stage it ended in under the same row lock. Returns the job only for the call that
 * ended it, so its follow-ups run once.
 */
async function finishJob(
  jobId: string,
  status: 'COMPLETED' | 'NOTHING_TO_BUILD' | 'FAILED',
  error?: unknown
): Promise<TCourseBuildJob | null> {
  const ending = await withRunningCourseBuildJob(jobId, async (tx, running) => {
    const ended = await updateRunningCourseBuildJob(
      jobId,
      {
        status,
        stage: 'done',
        finishedAt: new Date().toISOString(),
        reservedUsd: 0,
        reservedUsdByHolder: {},
        ...(error ? { error: errorOf(error) } : {})
      },
      tx
    );

    return { ended, endedStage: running.stage };
  });
  if (!ending?.ended) return null;

  if (status === 'FAILED') {
    await settleFailedBuild(jobId, ending.endedStage);
  }

  await recordCourseBuildResult(jobId, ending.endedStage);

  return ending.ended;
}

/**
 * Deletes the workspace courses a failed build never finished and records its result. Runs after the FAILED
 * transition commits, and again whenever settling the failure is retried, so a crash in between cannot leave an
 * unfinished course behind or lose the result. Never notifies: ending the build stays the single winner's job.
 */
async function settleFailedBuild(jobId: string, endedStage?: TCourseBuildJob['stage']): Promise<void> {
  const courses = await listCourseBuildCourses(jobId);
  const job = courses.some((course) => course.courseId && course.status !== 'READY')
    ? await getCourseBuildJobById(jobId)
    : null;
  for (const course of courses) {
    if (!job || !course.courseId || course.status === 'READY') continue;

    await discardOrphanCourse(jobId, job.organizationId, course.courseId);
    const current = await getCourseBuildCourseById(course.id);
    if (current && current.status !== 'READY') await updateCourseBuildCourse(course.id, { courseId: null });
  }

  const recorded = await getCourseBuildResultByJobId(jobId);
  await recordCourseBuildResult(jobId, endedStage ?? recorded?.endedStage ?? 'done');
}

/**
 * Ends the build once every planned course is ready or failed: completed when at least one course was created, and
 * then one email lists every course built from the site. An outline is not built from the site, so it is not emailed.
 */
async function settleCourses(jobId: string) {
  const courses = await listCourseBuildCourses(jobId);
  if (courses.some((course) => course.status !== 'READY' && course.status !== 'FAILED')) return;

  const ready = courses.filter((course) => course.status === 'READY' && course.courseId);
  const ended = ready.length
    ? await finishJob(jobId, 'COMPLETED')
    : await finishJob(jobId, 'FAILED', new Error('No course could be built'));
  const built = ready.filter((course) => courseBasisOf(course) !== 'outline');
  if (ended && built.length) await emailCoursesReady(ended, built);
}

/**
 * Ends a build that found nothing to teach. It creates one outline course from what the person typed and completes the
 * build, which still records why the site could not be read; if the outline cannot be created, the build ends with
 * nothing to build, as it did before.
 */
async function endWithOutline(jobId: string, request: LastResortRequest): Promise<void> {
  const job = await runningJob(jobId);
  if (!job) return;

  const organization = await getOrganizationById(job.organizationId);
  const sourceMap = (job.sourceMap ?? {}) as unknown as Partial<StoredSourceMap>;
  const scope = scopeOf(job);
  const productName = organization?.name || sourceMap.siteTitle || new URL(scope.websiteUrl).hostname;
  const homepageDescription = request.homepageDescription ?? homepageLineOf(sourceMap.siteTitle, productName, request);
  const outlineRequest = { ...request, homepageDescription };
  const createdVia = await createdViaOf(jobId);

  const courses = await listCourseBuildCourses(jobId);
  const interrupted = courses.find((course) => (course.plan as { basis?: unknown } | null)?.basis === 'outline');
  if (interrupted) {
    if (interrupted.status === 'READY') {
      await settleCourses(jobId);

      return;
    }

    const resumed = await resumeLastResortCourse({
      job,
      row: interrupted,
      productName,
      locale: scope.locale,
      request: outlineRequest,
      createdVia
    });
    if (!resumed) return;

    await settleCourses(jobId);

    return;
  }
  if (courses.length) return;

  try {
    await updateRunningCourseBuildJob(jobId, { stage: 'export' });
    const created = await createLastResortCourse({
      job,
      productName,
      locale: scope.locale,
      request: outlineRequest,
      createdVia
    });
    if (!created) return;

    await settleCourses(jobId);
  } catch (error) {
    console.error('course-build.last_resort_failed', { jobId, error: String(error) });
    await finishJob(jobId, 'NOTHING_TO_BUILD');
  }
}

/**
 * Resumes the outline course a worker left behind when it exited at the export stage, settling the build instead of
 * letting a retry of an earlier stage return at its own guard and strand it. False when the build has no outline.
 */
async function resumeOutlineCourse(jobId: string): Promise<boolean> {
  const courses = await listCourseBuildCourses(jobId);
  const outline = courses.find((course) => (course.plan as { basis?: unknown } | null)?.basis === 'outline');
  if (!outline) return false;

  const reason = (outline.plan as { reason?: unknown }).reason;
  await endWithOutline(jobId, { reason: isLastResortReason(reason) ? reason : 'empty' });

  return true;
}

/**
 * The homepage's title as the outline's one-line description, only when the site let us read its homepage: not when it
 * refuses AI input, and not when what answered was a block or a login page.
 */
function homepageLineOf(
  siteTitle: string | null | undefined,
  productName: string,
  request: LastResortRequest
): string | null {
  if (request.reason === 'refuses-ai-input' || request.reason === 'all-sources-blocked') return null;
  if (request.reason === 'login-only') return null;

  const title = siteTitle?.trim();

  return title && title.toLowerCase() !== productName.trim().toLowerCase() ? title : null;
}

export interface StartCourseBuildInput {
  organizationId: string;
  profileId: string;
  scope: TCourseBuildScopeInput;
}

export interface StartCourseBuildOptions {
  /** Runs under the organisation's build-start lock before the build is recorded; throw to refuse the start. */
  check?: (dbClient: DbOrTxClient) => Promise<void>;
}

/**
 * Records a new build under the organisation's build-start lock and enqueues its first stage once that commits. Throws
 * CONFLICT (409) while another build of the organisation is pending or running, and whatever `check` throws.
 */
export async function startCourseBuild(
  input: StartCourseBuildInput,
  options: StartCourseBuildOptions = {}
): Promise<TCourseBuildJob> {
  const scope = ZCourseBuildScope.parse(input.scope);
  const job = await withCourseBuildStartLock(input.organizationId, async (tx) => {
    if (await hasActiveCourseBuildJob(input.organizationId, tx)) {
      throw new AppError('A course build is already running', ErrorCodes.CONFLICT, 409);
    }

    await options.check?.(tx);

    return createCourseBuildJob({ organizationId: input.organizationId, profileId: input.profileId, scope }, tx);
  });

  try {
    await enqueue('discover', job);
  } catch (error) {
    const failed = await failPendingCourseBuildJob(job.id, errorOf(error));
    if (failed) await recordCourseBuildResult(job.id, failed.stage);
    throw error;
  }

  return job;
}

/**
 * Finds the product site and documentation sources, stores them, and enqueues one read per source. A retry of a
 * discovery that already stored its sources only queues the reads of sources still pending.
 */
export async function runCourseBuildDiscover(jobId: string, host: CourseBuildHost): Promise<void> {
  if (await resumeOutlineCourse(jobId)) return;

  const job = (await claimCourseBuildJob(jobId)) ?? (await runningJob(jobId));
  if (!job || (job.stage !== 'discover' && job.stage !== 'read')) return;

  const stored = await listCourseBuildSources(jobId);
  if (stored.length) {
    await enqueueReads(
      job,
      stored.filter((row) => row.status === 'PENDING')
    );
    return;
  }

  const scope = scopeOf(job);
  const map = await withSpend(job, 'discover', null, () =>
    discoverSources(scope.websiteUrl, { fetcher: host.fetcher })
  );
  const { sources, ...sourceMap } = map;
  const sourceRows = sources.map((source, position) => ({
    jobId,
    position,
    kind: source.kind,
    url: source.url,
    source: source as unknown as Record<string, unknown>
  }));
  const rows = await withRunningCourseBuildJob(jobId, async (tx) => {
    await updateRunningCourseBuildJob(
      jobId,
      { sourceMap: sourceMap as unknown as Record<string, unknown>, stage: 'read' },
      tx
    );

    return createCourseBuildSources(sourceRows, tx);
  });
  if (!rows) return;

  if (!rows.length) {
    const reason = discoveryStopReason(map.skipped);
    await updateRunningCourseBuildJob(jobId, {
      gate: { passed: false, reason, teachablePages: 0, words: 0 }
    });
    await endWithOutline(jobId, { reason: lastResortReasonOf(reason) });
    return;
  }

  await enqueueReads(job, rows);
}

/** Enqueues one read per source, documentation before the product site. */
async function enqueueReads(job: TCourseBuildJob, rows: TCourseBuildSource[]) {
  const documentationFirst = [...rows].sort(
    (left, right) => Number(left.kind === 'product-site') - Number(right.kind === 'product-site')
  );
  for (const row of documentationFirst) await enqueue('read', job, { sourceId: row.id });
}

/** Moves on to the understand stage once no source is pending or being read. */
async function afterSourceSettled(job: TCourseBuildJob) {
  const unfinished = await countUnfinishedCourseBuildSources(job.id);
  if (unfinished === 0) await enqueue('understand', job);
}

/**
 * A signal that aborts as soon as the build leaves RUNNING or its gate fails, checked every `pollMs`, and, given a
 * deadline, at `deadlineAt` plus a short grace. Call `release` once the work has ended.
 */
function stageAbortSignal(
  jobId: string,
  pollMs: number,
  deadlineAt?: number
): { signal: AbortSignal; release: () => void } {
  const controller = new AbortController();
  const deadline =
    deadlineAt === undefined
      ? undefined
      : setTimeout(
          () => controller.abort(new Error('The read passed its deadline')),
          deadlineAt - Date.now() + READ_ABORT_GRACE_MS
        );
  const poll = setInterval(() => {
    void runningJob(jobId)
      .then((job) => {
        if (!job) controller.abort(new Error('The build is no longer running'));
        else if (job.gate?.passed === false) {
          controller.abort(new Error("The build's material did not pass the gate"));
        }
      })
      .catch(() => undefined);
  }, pollMs);
  deadline?.unref?.();
  poll.unref?.();

  return {
    signal: controller.signal,
    release: () => {
      clearTimeout(deadline);
      clearInterval(poll);
    }
  };
}

/** Whether every source of the build was read or failed, so the material the gate judges is complete. */
async function everySourceRead(jobId: string, tx: DbOrTxClient): Promise<boolean> {
  const sources = await listCourseBuildSources(jobId, tx);

  return sources.every((source) => source.status === 'READ' || source.status === 'FAILED' || Boolean(source.readAt));
}

/**
 * Runs the understand stage's gate as soon as the last source is read, while earlier sources may still be carded. A
 * failed gate is stored on the job, which stops those cards (`stageAbortSignal`), and false is returned so no more are
 * made; the understand stage then ends the build as it would have.
 */
async function gatePassesOnceRead(job: TCourseBuildJob): Promise<boolean> {
  const reads = await loadReads(job.id, (source) => source.status !== 'FAILED');
  const prepared = prepareCorpus(reads, scopeOf(job).locale);
  if (prepared.gate.passed) return true;

  await updateRunningCourseBuildJob(job.id, { gate: prepared.gate });

  return false;
}

/**
 * The languages to ask video captions in: the language most of the build's pages read so far are in, looked up when
 * the first video is met, then the scope's.
 */
function captionLanguages(jobId: string, scopeLocale: string): () => Promise<string[]> {
  let languages: Promise<string[]> | null = null;

  return () => {
    languages ??= getCourseBuildMainPageLocale(jobId)
      .catch(() => null)
      .then((siteLocale) => [...new Set([siteLocale, scopeLocale].filter((value): value is string => !!value))]);

    return languages;
  };
}

/**
 * The read a retry found already committed on its source: the pages, outcome and `readAt` were stored in one
 * transaction, while the final `READ` update had not landed. Returns null when the source has no committed read, so
 * the retry crawls only when there is none.
 */
async function committedRead(
  jobId: string,
  sourceRow: TCourseBuildSource
): Promise<Awaited<ReturnType<typeof readStage>> | null> {
  if (!sourceRow.readAt) return null;

  const pages = (await listCourseBuildPages(jobId))
    .filter((row) => row.sourceId === sourceRow.id)
    .map((row) => row.page as unknown as SourcePage);
  const completeness = (sourceRow.completeness ?? {}) as unknown as CompletenessReport;

  return {
    source: sourceRow.source as unknown as DiscoveredSource,
    outcome: (sourceRow.outcome ?? 'read') as SourceOutcome,
    pages,
    media: {},
    completeness,
    readAt: sourceRow.readAt
  };
}

/**
 * Reads one source and stores its pages. A retry of a read whose source is already `READ` only hands the build on to
 * the understand stage, and a retry that finds a committed read only cards it, so neither pays for the crawl again.
 */
export async function runCourseBuildRead(jobId: string, sourceId: string, host: CourseBuildHost): Promise<void> {
  const job = await runningJob(jobId);
  const sourceRow = await getCourseBuildSourceById(sourceId);
  if (!job || !sourceRow || sourceRow.jobId !== jobId) return;
  if (sourceRow.status === 'READ') {
    await afterSourceSettled(job);
    return;
  }
  if (sourceRow.status === 'READING') {
    const read = await committedRead(jobId, sourceRow);
    if (read) {
      const lastRead = await withRunningCourseBuildJob(jobId, async (tx) => everySourceRead(jobId, tx));
      if (lastRead === null) return;

      if (!lastRead || (await gatePassesOnceRead(job))) {
        await cardReadSource(job, sourceRow, read.source, read, host);
      }

      const settled = await withRunningCourseBuildJob(jobId, async (tx) => {
        await updateCourseBuildSource(sourceId, { status: 'READ', pagesRead: read.pages.length }, tx);

        return true;
      });
      if (settled) await afterSourceSettled(job);

      return;
    }
  }

  const scope = scopeOf(job);
  const source = sourceRow.source as unknown as DiscoveredSource;
  const sourceMap = (job.sourceMap ?? {}) as unknown as StoredSourceMap;
  const captureImage = host.captureImage;
  const captionBudget = buildReservations(job, { sourceId });
  let captionsUsd = 0;
  await updateCourseBuildSource(sourceId, { status: 'READING', pagesRead: 0, readAt: null });

  let pagesRead = 0;
  let lastWrite = Date.now();
  const siblings = (await listCourseBuildSources(jobId)).filter((row) => row.id !== sourceId);
  const siblingSources = siblings.map((row) => row.source as unknown as DiscoveredSource);
  const hasDocumentation = siblingSources.some((entry) => entry.kind !== 'product-site' && entry.access === 'open');
  const maxPages =
    source.kind !== 'product-site'
      ? scope.maxPagesPerSource
      : hasDocumentation || scope.productSitePages === 0
        ? scope.productSitePages
        : Math.max(scope.productSitePages, COURSE_BUILD_PRODUCT_SITE_PAGES_WITHOUT_DOCS);
  const deadlineAt = Date.now() + Math.min(READ_MAX_BUDGET_MS, READ_BASE_BUDGET_MS + maxPages * READ_PAGE_BUDGET_MS);
  const captionsFor = captionsProviderFor(
    {
      reserve: (costUsd) => captionBudget.reserve(costUsd),
      settle: async (reservedUsd, costUsd) => {
        captionsUsd += costUsd;
        await captionBudget.settle(reservedUsd, costUsd);
      }
    },
    captionLanguages(jobId, scope.locale)
  );
  const siblingRoots = siblingSources.map((entry) => entry.url);
  const abort = stageAbortSignal(jobId, READ_STATUS_POLL_MS, deadlineAt);
  const read = await withSpend(job, `read:${sourceRow.position + 1}`, null, () =>
    readStage({
      source,
      sourceMap,
      fetcher: host.fetcher,
      renderer: host.renderer,
      locale: scope.locale,
      maxPages,
      deadlineAt,
      signal: abort.signal,
      siblingRoots,
      extractPdf: extractPdfText,
      captionsFor,
      captureImage: captureImage ? (imageUrl) => captureImage(imageUrl, job.organizationId) : undefined,
      onPage: () => {
        pagesRead += 1;
        if (Date.now() - lastWrite < PROGRESS_WRITE_MS) return;

        lastWrite = Date.now();
        void updateCourseBuildSource(sourceId, { pagesRead }).catch(() => undefined);
      }
    })
  ).finally(async () => {
    abort.release();
    if (!captionsUsd) return;

    await addCourseBuildJobCost(jobId, `read:${sourceRow.position + 1}`, {
      byRole: { captions: captionsUsd },
      seconds: 0
    }).catch((error: unknown) =>
      console.error('course-build.spend_record_failed', { jobId, stage: 'read', error: String(error) })
    );
  });

  const pageRows = read.pages.map((page, position) => ({
    jobId,
    sourceId,
    url: page.url,
    position,
    page: page as unknown as Record<string, unknown>,
    media: (read.media[page.id] ?? null) as unknown as Record<string, unknown> | null
  }));
  const lastRead = await withRunningCourseBuildJob(jobId, async (tx) => {
    await replaceCourseBuildSourcePages(sourceId, pageRows, tx);
    await updateCourseBuildSource(
      sourceId,
      {
        outcome: read.outcome,
        completeness: read.completeness as unknown as Record<string, unknown>,
        readAt: read.readAt
      },
      tx
    );

    return everySourceRead(jobId, tx);
  });
  if (lastRead === null) return;

  if (!lastRead || (await gatePassesOnceRead(job))) await cardReadSource(job, sourceRow, source, read, host);
  const settled = await withRunningCourseBuildJob(jobId, async (tx) => {
    await updateCourseBuildSource(sourceId, { status: 'READ', pagesRead: read.pages.length }, tx);

    return true;
  });
  if (settled) await afterSourceSettled(job);
}

/**
 * Makes the page cards of a source that was just read, so they overlap the reads still running. The source stays
 * `READING` until its cards are stored, so the understand stage never starts while any source is being carded. When the
 * last read fails the gate, or the build stops, the cards queued or in flight are aborted, so the build spends nothing
 * more on them. Never fails the read: the understand stage makes whatever card is missing.
 */
async function cardReadSource(
  job: TCourseBuildJob,
  sourceRow: { id: string; position: number },
  source: DiscoveredSource,
  read: Awaited<ReturnType<typeof readStage>>,
  host: CourseBuildHost
): Promise<void> {
  const abort = stageAbortSignal(job.id, CARD_STATUS_POLL_MS);
  try {
    const current = await runningJob(job.id);
    if (!current) return;

    const client = stageClient(host, current, { sourceId: sourceRow.id });
    const stage: ReadSourceStage = {
      source,
      outcome: read.outcome,
      pages: read.pages,
      media: read.media,
      completeness: read.completeness,
      readAt: read.readAt
    };
    const locale = scopeOf(job).locale;
    const corpusLocale = await settledCorpusLocale(job.id, stage, locale);
    const run = await withSpend(job, `card:${sourceRow.position + 1}`, client, () =>
      cardSource(client, stage, locale, { concurrency: SOURCE_CARD_CONCURRENCY, corpusLocale, signal: abort.signal })
    );

    const rows = await listCourseBuildPages(job.id);
    const rowIdByPageId = new Map(
      rows.filter((row) => row.sourceId === sourceRow.id).map((row) => [(row.page as unknown as SourcePage).id, row.id])
    );
    const cards = [...run.cards.values()].flatMap((card) => {
      const pageRowId = rowIdByPageId.get(card.pageId);

      return pageRowId ? [{ pageRowId, card: card as unknown as Record<string, unknown> }] : [];
    });
    await withRunningCourseBuildJob(job.id, async (tx) => {
      await setCourseBuildPageCards(cards, tx);

      return true;
    });
  } catch (error) {
    console.error('course-build.source_cards_failed', { jobId: job.id, sourceId: sourceRow.id, error: String(error) });
  } finally {
    abort.release();
  }
}

/**
 * The language the build's corpus is in once an earlier source has been read: the merged corpus of the sources read so
 * far and this one decides it. Undefined while this is the first source, so its own material decides.
 */
async function settledCorpusLocale(
  jobId: string,
  current: ReadSourceStage,
  scopeLocale: string
): Promise<string | undefined> {
  const earlier = await loadReads(jobId);
  if (!earlier.length) return undefined;

  return prepareCorpus([...earlier, current], scopeLocale).corpus.locale;
}

/**
 * A read that failed for good: the source is recorded as failed, the budget its read held is freed, and the build goes
 * on with the others. When it was the last source left to read, the gate runs at once, as after a read.
 */
export async function failCourseBuildRead(jobId: string, sourceId: string, error: unknown): Promise<void> {
  await releaseCourseBuildReservations(jobId, reservationHolder({ sourceId }));
  const failed = await withRunningCourseBuildJob(jobId, async (tx, job) => {
    const row = await getCourseBuildSourceById(sourceId, tx);
    if (!row || row.jobId !== jobId) return null;
    if (row.status === 'READ') return { job, alreadyRead: true as const, lastRead: false as const };

    await updateCourseBuildSource(sourceId, { status: 'FAILED', error: errorOf(error) }, tx);

    const lastRead = await everySourceRead(jobId, tx);

    return { job, alreadyRead: false as const, lastRead };
  });
  if (!failed) return;

  if (failed.alreadyRead) {
    await afterSourceSettled(failed.job);

    return;
  }

  if (failed.lastRead) await gatePassesOnceRead(failed.job);
  await afterSourceSettled(failed.job);
}

/**
 * Builds the corpus and runs the gate; when it passes, makes page cards and the glossary. A retry of a stage whose
 * understanding is already stored only queues the plan stage, or does nothing once a later stage has taken over.
 */
export async function runCourseBuildUnderstand(jobId: string, host: CourseBuildHost): Promise<void> {
  const running = await runningJob(jobId);
  if (!running) return;
  if (running.understanding) {
    if (running.stage === 'plan') await enqueue('plan', running);
    return;
  }

  const job = await updateRunningCourseBuildJob(jobId, { stage: 'understand' });
  if (!job) return;

  const scope = scopeOf(job);
  const prepared = prepareCorpus(await loadReads(jobId), scope.locale);
  await updateRunningCourseBuildJob(jobId, { gate: prepared.gate });
  if (!prepared.gate.passed) {
    await endWithOutline(jobId, { reason: lastResortReasonOf(prepared.gate.reason) });
    return;
  }

  const client = stageClient(host, job, {});
  const pages = await listCourseBuildPages(jobId);
  const cachedCards = new Map(
    pages.flatMap((row) =>
      row.card ? [[(row.card as unknown as PageCard).pageId, row.card as unknown as PageCard] as const] : []
    )
  );
  const understanding = await withSpend(job, 'understand', client, () =>
    understandStage(client, prepared, { cachedCards })
  );

  const rowIdByPageId = new Map(pages.map((row) => [(row.page as unknown as SourcePage).id, row.id]));
  const cards = understanding.cards.flatMap((card) => {
    const pageRowId = rowIdByPageId.get(card.pageId);

    return pageRowId ? [{ pageRowId, card: card as unknown as Record<string, unknown> }] : [];
  });
  const { cards: _cards, ...stored } = understanding;
  const understood = await withRunningCourseBuildJob(jobId, async (tx) => {
    await setCourseBuildPageCards(cards, tx);

    return updateRunningCourseBuildJob(
      jobId,
      { understanding: stored as unknown as Record<string, unknown>, stage: 'plan' },
      tx
    );
  });
  if (!understood) return;

  await enqueue('plan', job);
}

/** What a planned course is taught from: its topic, else documentation when most of its pages' words are documentation. */
export function basisOfPlan(plan: CoursePlan, prepared: PreparedCorpus): TCourseBuildCourseBasis {
  if (plan.course.kind === 'topic') return 'topic';

  const planned = new Set(plan.course.pageIds);
  let documentationWords = 0;
  let otherWords = 0;
  for (const page of prepared.corpus.pages) {
    if (!planned.has(page.pageId)) continue;

    if ((page.rung ?? 1) === 1) documentationWords += page.wordCount;
    else otherWords += page.wordCount;
  }

  return documentationWords >= otherWords ? 'documentation' : 'product';
}

/** What the budget prices one course at: its estimate, and the source characters that estimate is fitted to. */
function estimateOfPlan(plan: CoursePlan, corpus: Corpus): { estimateUsd: number; sourceChars: number } {
  const briefs = courseBriefs(plan, corpus, []);
  const sourceChars = briefs.reduce((total, brief) => total + writerSourceChars(brief), 0);
  const estimateUsd = courseCostEstimateUsd(plan, corpus);

  return { estimateUsd, sourceChars };
}

/**
 * Plans the course list and each course's sections, then enqueues one write per course. A retry of a plan that already
 * stored its courses only queues the writes of courses still planned.
 */
export async function runCourseBuildPlan(jobId: string, host: CourseBuildHost): Promise<void> {
  if (await resumeOutlineCourse(jobId)) return;

  const plannedCourses = await listCourseBuildCourses(jobId);
  if (plannedCourses.length) {
    const running = await runningJob(jobId);
    if (!running) return;

    for (const row of plannedCourses.filter((course) => course.status === 'PLANNED')) {
      await enqueue('write', running, { courseBuildCourseId: row.id });
    }
    return;
  }

  const job = await updateRunningCourseBuildJob(jobId, { stage: 'plan' });
  if (!job) return;

  const scope = scopeOf(job);
  const prepared = prepareCorpus(await loadReads(jobId), scope.locale);
  const understanding = await loadUnderstanding(job);
  const client = stageClient(host, job, {});
  const planned = await withSpend(job, 'plan', client, () =>
    planStage(client, { prepared, understanding, answers: scope.answers, courseCount: scope.courseCount })
  );

  const estimates = new Map(planned.plans.map((plan) => [plan, estimateOfPlan(plan, prepared.corpus)]));
  const remainingUsd = scope.budgetUsd - client.spentUsd;
  const { kept, dropped } = affordablePlans(planned.plans, remainingUsd, (plan) => estimates.get(plan)!.estimateUsd);
  const droppedForBudget = dropped.map((plan) => plan.title);
  const setAside = dropped.map((plan) => {
    const { estimateUsd } = estimates.get(plan)!;

    return { title: plan.title, sections: plan.sections.length, estimateUsd };
  });
  const courseList = { ...planned.courseList, droppedForBudget, setAside, plannedCount: planned.plans.length };

  const courseRows = kept.map((plan, position) => {
    const estimate = estimates.get(plan)!;
    const storedPlan = {
      ...plan,
      basis: basisOfPlan(plan, prepared),
      estimateUsd: estimate.estimateUsd,
      sourceChars: estimate.sourceChars
    };

    return {
      jobId,
      position,
      title: plan.title,
      plan: storedPlan,
      sectionsTotal: plan.sections.length
    };
  });
  const rows = await withRunningCourseBuildJob(jobId, async (tx) => {
    await updateRunningCourseBuildJob(jobId, { courseList, stage: 'write' }, tx);

    return createCourseBuildCourses(courseRows, tx);
  });
  if (!rows) return;

  if (!rows.length) {
    await updateRunningCourseBuildJob(jobId, { gate: { passed: false, reason: 'no-courses' } });
    await endWithOutline(jobId, { reason: 'empty' });
    return;
  }

  for (const row of rows) await enqueue('write', job, { courseBuildCourseId: row.id });
}

interface CourseContext {
  job: TCourseBuildJob;
  row: TCourseBuildCourse;
  scope: TCourseBuildScope;
  reads: ReadSourceStage[];
  prepared: PreparedCorpus;
  understanding: Understanding;
}

async function courseContext(jobId: string, courseBuildCourseId: string): Promise<CourseContext | null> {
  const job = await runningJob(jobId);
  const row = await getCourseBuildCourseById(courseBuildCourseId);
  if (!job || !row || row.jobId !== jobId) return null;

  const scope = scopeOf(job);
  const reads = await loadReads(jobId);
  const prepared = prepareCorpus(reads, scope.locale);
  const understanding = await loadUnderstanding(job);

  return { job, row, scope, reads, prepared, understanding };
}

/**
 * Writes one planned course. A retry of a write whose course is already written only queues its finish stage, so the
 * stored course is not written, and paid for, again.
 */
export async function runCourseBuildWrite(jobId: string, courseBuildCourseId: string, host: CourseBuildHost) {
  const context = await courseContext(jobId, courseBuildCourseId);
  if (!context) return;

  const { job, row } = context;
  if (row.status === 'CHECKING' && row.written) {
    await enqueue('finish', job, { courseBuildCourseId: row.id });
    return;
  }
  if (row.status !== 'PLANNED' && row.status !== 'WRITING') return;
  const writing = await updateRunningCourseBuildCourse(jobId, row.id, { status: 'WRITING', sectionsWritten: 0 });
  if (!writing) return;
  if ((row.plan as unknown as CoursePlan).sections.length >= 2) void startPageTheme(job, host);

  const client = stageClient(host, job, { courseBuildCourseId: row.id });
  const written = await withSpend(job, `write:${row.position + 1}`, client, () =>
    writeStage(client, {
      plan: row.plan as unknown as CoursePlan,
      corpus: context.prepared.corpus,
      glossary: context.understanding.glossary,
      fetchedAt: fetchedAtOf(context.reads),
      storedImages: host.captureImage ? storedImages(context.reads) : undefined,
      fetcher: host.fetcher,
      blockCatalogue: courseBuilderBlockCatalogue(),
      holdVisuals: visualsHold(jobId, visualsHolder({ courseBuildCourseId: row.id })),
      onSectionDone: () => void incrementCourseBuildSectionsWritten(row.id).catch(() => undefined)
    })
  );

  const checking = await updateRunningCourseBuildCourse(jobId, row.id, {
    written: written as unknown as Record<string, unknown>,
    status: 'CHECKING'
  });
  if (!checking) return;

  await enqueue('finish', job, { courseBuildCourseId: row.id });
}

/**
 * Why a finished course is not exported: some of its lessons or questions could not be checked, so their claims and
 * answer keys were never verified or repaired, or a check left the course invalid. Null for a valid course.
 */
function uncheckedError(finished: FinishedCourse): Error | null {
  const count = finished.check.unchecked;
  if (count) {
    const error = new Error(
      `The checks of ${count} lessons or questions of "${finished.course.title}" failed, so the course is not exported`
    );
    error.name = 'UNCHECKED_ITEMS';

    return error;
  }
  if (finished.valid) return null;

  return new Error(`The course "${finished.course.title}" did not pass its checks, so the course is not exported`);
}

/**
 * Checks and repairs one written course, then merges sections left with fewer than 2 lessons. A course left with
 * lessons or questions unchecked fails the stage, so the queue tries it again and fails the course after its last
 * attempt. A retry of a stage whose course is already checked only queues its export, so the checks do not run again.
 */
export async function runCourseBuildFinish(jobId: string, courseBuildCourseId: string, host: CourseBuildHost) {
  const context = await courseContext(jobId, courseBuildCourseId);
  if (!context?.row.written) return;

  const { job, row } = context;
  if (row.status === 'EXPORTING' && row.finished) {
    await enqueue('export', job, { courseBuildCourseId: row.id });
    return;
  }
  if (row.status !== 'CHECKING') return;
  const plan = row.plan as unknown as CoursePlan;
  const otherCourseTitles = (await listCourseBuildCourses(jobId))
    .filter((course) => course.id !== row.id)
    .map((course) => course.title);
  const client = stageClient(host, job, { courseBuildCourseId: row.id });
  const finished = await withSpend(job, `finish:${row.position + 1}`, client, () =>
    finishStage(client, {
      plan,
      corpus: context.prepared.corpus,
      glossary: context.understanding.glossary,
      fetchedAt: fetchedAtOf(context.reads),
      written: row.written as unknown as WrittenCourse,
      otherCourseTitles,
      blockCatalogue: courseBuilderBlockCatalogue()
    })
  );
  const unchecked = uncheckedError(finished);
  if (unchecked) throw unchecked;

  const exporting = await updateRunningCourseBuildCourse(jobId, row.id, {
    finished: finished as unknown as Record<string, unknown>,
    status: 'EXPORTING'
  });
  if (!exporting) return;

  await enqueue('export', job, { courseBuildCourseId: row.id });
}

/** The courses of a build still to be written or checked: what its budget must keep paying for. */
function unwrittenCourses(courses: TCourseBuildCourse[]): TCourseBuildCourse[] {
  return courses.filter((course) => UNWRITTEN_COURSE_STATUSES.includes(course.status));
}

/**
 * What the build's budget has left over once what it spent is taken, each course still to be written or checked keeps
 * the rest of its estimate and every other holder keeps what it holds: all the lowest-priority uses of the budget, the
 * page theme and lesson visuals, may spend, so they never set a course aside. A course's requests in flight are paid
 * from its estimate, which already carries `COURSE_COST_MARGIN`, so the courses' own reservations are counted inside
 * their estimates rather than beside them; counting their most possible cost instead would leave nothing over while
 * any course is being written, the only time visuals are asked for. Nothing records which course a stage still running
 * spends for, so what the job's total holds beyond `costByRole` is protected on its own beside the estimates: a request
 * may never take money a course's next stage needs, and visuals, the first use of the budget to go, get less while a
 * stage runs instead.
 */
function leftOverOf(job: TCourseBuildJob, courses: TCourseBuildCourse[]): number {
  const held = job.reservedUsdByHolder;
  const owedToCourses = courses.reduce(
    (total, course) =>
      total + Math.max(0, (course.plan.estimateUsd ?? 0) - courseCostUsd(job.costByRole, course.position)),
    0
  );
  const courseHolders = new Set(courses.map((course) => reservationHolder({ courseBuildCourseId: course.id })));
  const heldElsewhere = Object.entries(held).reduce(
    (total, [holder, amount]) => (courseHolders.has(holder) ? total : total + amount),
    0
  );
  const recordedUsd = Object.values(job.costByRole).reduce((total, cost) => total + cost, 0);
  const unrecordedUsd = Math.max(0, job.costUsd - recordedUsd);

  return scopeOf(job).budgetUsd - recordedUsd - owedToCourses - unrecordedUsd - heldElsewhere;
}

/**
 * What a build's budget has left over (`leftOverOf`), read with its courses. The courses are read before the job row: a
 * course only moves on once its spend is recorded, so one read as still to be written or checked keeps its estimate less
 * what the newer job row shows it spent, and a course read as moved on has all its spend in that row. Null once the
 * build is gone.
 */
async function budgetLeftOverUsd(jobId: string): Promise<{ job: TCourseBuildJob; leftOverUsd: number } | null> {
  const courses = unwrittenCourses(await listCourseBuildCourses(jobId));
  const job = await getCourseBuildJobById(jobId);
  if (!job) return null;

  return { job, leftOverUsd: leftOverOf(job, courses) };
}

/** Whether the build's budget can pay for a page theme without taking from any course (`budgetLeftOverUsd`). */
async function pageThemeAffordable(jobId: string): Promise<boolean> {
  const budget = await budgetLeftOverUsd(jobId);

  return !!budget && budget.leftOverUsd >= PAGE_THEME_MAX_USD;
}

/**
 * Holds one write stage's visuals requests (`WriteCourseInput.holdVisuals`): a request is held only while what the
 * budget has left over pays for it, for every request of every stage still in flight and `PAGE_THEME_MAX_USD` while the
 * theme is not settled. The check and the hold run in the job's row lock (`holdCourseBuildBudget`), so two stages
 * asking at once never both take the same money, and a hold the job row carries is what the next check sees; its
 * release, once the request has settled, lets the next one count it as spent.
 */
function visualsHold(jobId: string, holder: string): (costUsd: number) => Promise<(() => void) | null> {
  return async (costUsd) => {
    const held = await holdCourseBuildBudget(jobId, holder, costUsd, async (job, tx) => {
      const courses = unwrittenCourses(await listCourseBuildCourses(jobId, tx));
      const theme = ZStoredPageTheme.safeParse(job.pageTheme);
      const themeSettled = theme.success && theme.data.state !== 'designing';

      return leftOverOf(job, courses) >= costUsd + (themeSettled ? 0 : PAGE_THEME_MAX_USD);
    }).catch(() => false);
    if (!held) return null;

    return () =>
      void releaseCourseBuildHold(jobId, holder, costUsd).catch((error: unknown) =>
        console.error('course-build.visuals_hold_release_failed', { jobId, error: String(error) })
      );
  };
}

/**
 * Designs the organisation's page theme, or reuses the one an earlier build designed for the same page contract and
 * brand: none when the budget has too little left over, and none when no theme passed the harness.
 */
async function settlePageTheme(
  job: TCourseBuildJob,
  verifyPageTheme: TVerifyPageTheme,
  host: CourseBuildHost
): Promise<TStoredPageTheme> {
  const organization = await getOrganizationById(job.organizationId);
  const sourceMap = (job.sourceMap ?? {}) as unknown as Partial<StoredSourceMap>;
  const tokens = pageBrandTokens({
    colour: organization?.theme ?? null,
    productName: organization?.name || sourceMap.siteTitle || new URL(scopeOf(job).websiteUrl).hostname,
    siteTitle: sourceMap.siteTitle ?? null
  });

  const earlier = await findOrganizationPageTheme(job.organizationId, PAGE_CONTRACT_VERSION, pageTokensHash(tokens));
  const reused = ZStoredPageTheme.safeParse(earlier?.pageTheme);
  if (earlier && reused.success && reused.data.state === 'ready') {
    return { state: 'ready', theme: reused.data.theme, reusedFrom: earlier.jobId };
  }
  if (!(await pageThemeAffordable(job.id))) return { state: 'default', reason: 'budget' };

  const client = stageClient(host, job, { pageTheme: true });
  const abort = stageAbortSignal(job.id, PAGE_THEME_POLL_MS);
  const designed = await withSpend(job, 'theme', client, () =>
    designPageTheme(client, tokens, verifyPageTheme, abort.signal)
  ).finally(abort.release);
  if (designed.theme) return { state: 'ready', theme: designed.theme };
  if (designed.error) {
    console.error('course-build.page_theme_failed', { jobId: job.id, error: designed.error });
  }

  return { state: 'default', reason: designed.error ? 'error' : 'failed', attempts: designed.attempts.length };
}

/**
 * Settles the page theme a caller has claimed on the job row and stores it; any failure stores the default theme. It
 * first frees what the theme still reserves, left by an export that died designing it and whose stale claim this one
 * took over, since no restarted stage holds the theme's reservations.
 */
async function designClaimedPageTheme(
  job: TCourseBuildJob,
  verifyPageTheme: TVerifyPageTheme,
  host: CourseBuildHost
): Promise<TStoredPageTheme> {
  const settled = await releaseCourseBuildReservations(job.id, reservationHolder({ pageTheme: true }))
    .then(() => settlePageTheme(job, verifyPageTheme, host))
    .catch((error: unknown): TStoredPageTheme => {
      console.error('course-build.page_theme_failed', { jobId: job.id, error: String(error) });

      return { state: 'default', reason: 'error' };
    });
  await setCourseBuildPageTheme(job.id, settled);

  return settled;
}

/**
 * Starts the build's page theme when a course with two or more sections starts writing, since such a course nearly
 * always gets a page, so the theme is ready long before the first export. Never blocks or fails the write: it only
 * claims the theme when no one has, and an export that needs the theme waits for this design.
 */
async function startPageTheme(job: TCourseBuildJob, host: CourseBuildHost): Promise<void> {
  const { verifyPageTheme } = host;
  if (!verifyPageTheme || job.pageTheme) return;

  try {
    const staleBefore = new Date(Date.now() - PAGE_THEME_CLAIM_STALE_MS).toISOString();
    if (await claimCourseBuildPageTheme(job.id, staleBefore)) await designClaimedPageTheme(job, verifyPageTheme, host);
  } catch (error) {
    console.error('course-build.page_theme_failed', { jobId: job.id, error: String(error) });
  }
}

/**
 * The look of a course's pages: the build's page theme, stored on the job, so every course of the build shares it. An
 * export waits for a design in flight, started early by the write stage; it claims and designs the theme itself when
 * none was started or the claim went stale. The default theme with no browser, when the build ended, and on any
 * failure.
 */
async function pageThemeFor(job: TCourseBuildJob, host: CourseBuildHost): Promise<TPageThemeStyle> {
  const { verifyPageTheme } = host;
  if (!verifyPageTheme) {
    if (!job.pageTheme) {
      const stored = await setCourseBuildPageThemeIfUnset(job.id, { state: 'default', reason: 'no-browser' }).catch(
        (error: unknown): null => {
          console.error('course-build.page_theme_failed', { jobId: job.id, error: String(error) });

          return null;
        }
      );
      const theme = ZStoredPageTheme.safeParse(stored);
      if (theme.success && theme.data.state === 'ready') return theme.data.theme;
    }

    return DEFAULT_PAGE_THEME;
  }

  try {
    for (;;) {
      const current = await getCourseBuildJobById(job.id);
      if (current?.status !== 'RUNNING') return DEFAULT_PAGE_THEME;

      const stored = ZStoredPageTheme.safeParse(current.pageTheme);
      if (stored.success && stored.data.state === 'ready') return stored.data.theme;
      if (current.pageTheme && !(stored.success && stored.data.state === 'designing')) return DEFAULT_PAGE_THEME;

      const staleBefore = new Date(Date.now() - PAGE_THEME_CLAIM_STALE_MS).toISOString();
      if (await claimCourseBuildPageTheme(job.id, staleBefore)) break;
      await new Promise((resolve) => setTimeout(resolve, PAGE_THEME_POLL_MS));
    }

    const settled = await designClaimedPageTheme(job, verifyPageTheme, host);

    return settled.state === 'ready' ? settled.theme : DEFAULT_PAGE_THEME;
  } catch (error) {
    console.error('course-build.page_theme_failed', { jobId: job.id, error: String(error) });

    return DEFAULT_PAGE_THEME;
  }
}

/**
 * Creates one finished course in the organisation, unpublished, from its learning package. A retry of an export whose
 * course is already ready only settles the build.
 */
export async function runCourseBuildExport(jobId: string, courseBuildCourseId: string, host: CourseBuildHost) {
  const context = await courseContext(jobId, courseBuildCourseId);
  if (!context) return;

  if (context.row.status === 'READY') {
    await settleCourses(jobId);
    return;
  }
  if (!context.row.finished) return;

  const { row } = context;
  const finished = row.finished as unknown as FinishedCourse;
  const unchecked = uncheckedError(finished);
  if (unchecked) {
    await failCourseBuildCourse(jobId, row.id, unchecked);
    return;
  }

  const client = stageClient(host, context.job, { courseBuildCourseId: row.id });
  const language = context.prepared.corpus.locale;
  const labels = await withSpend(context.job, `export:${row.position + 1}`, client, () =>
    packageLabels(client, language).catch((error: unknown) => {
      console.warn('course-build.package_labels_failed', {
        jobId,
        courseBuildCourseId: row.id,
        language,
        error: String(error)
      });

      return ENGLISH_PACKAGE_LABELS;
    })
  );
  const job = (await getCourseBuildJobById(jobId)) ?? context.job;
  const sourceMap = (job.sourceMap ?? { needsConfirmation: [], skipped: [] }) as unknown as StoredSourceMap;
  const totalSeconds = Object.values(job.secondsByStage).reduce((sum, seconds) => sum + seconds, 0);
  const report = buildReport({
    sourceMap,
    sources: context.reads,
    prepared: context.prepared,
    finished: [finished],
    cost: { totalUsd: job.costUsd, byRole: job.costByRole },
    timings: { totalSeconds, byStage: job.secondsByStage }
  });
  if (!(await runningJob(jobId))) return;

  const pkg = coursePackage(finished.course, report, language, labels);
  const theme = packageCourseHasPages(pkg, finished.course.key) ? await pageThemeFor(job, host) : DEFAULT_PAGE_THEME;
  const createdVia = await createdViaOf(jobId);
  let workspaceCourseId: string | null = row.courseId;
  const published = await publishPackageCourse({
    organizationId: job.organizationId,
    profileId: job.profileId,
    pkg,
    courseKey: finished.course.key,
    idempotencyKey: `course-build:${row.id}`,
    createdVia,
    existingCourseId: row.courseId,
    onCourseCreated: async (courseId) => {
      workspaceCourseId = courseId;
      await updateCourseBuildCourse(row.id, { courseId });
    },
    theme
  }).catch(async (error: unknown) => {
    await discardEndedExport(jobId, job.organizationId, row.id, workspaceCourseId);
    throw error;
  });

  const ready = await updateRunningCourseBuildCourse(jobId, row.id, {
    status: 'READY',
    courseId: published.courseId,
    courseImportDraftId: published.courseImportDraftId
  });
  if (!ready) {
    if (await discardOrphanCourse(jobId, job.organizationId, published.courseId)) {
      const current = await getCourseBuildCourseById(row.id);
      if (current && current.status !== 'READY' && current.courseId === published.courseId) {
        await updateCourseBuildCourse(row.id, { courseId: null });
      }
    }

    return;
  }

  await settleCourses(jobId);
}

/**
 * Cleans up the workspace course an export created when its build ended while the course was being published: a
 * canceled or reaped build leaves no partial course behind, since no later attempt exports it. Leaves a ready course,
 * and keeps the row's id until the course is confirmed gone.
 */
async function discardEndedExport(
  jobId: string,
  organizationId: string,
  courseBuildCourseId: string,
  courseId: string | null
): Promise<void> {
  if (!courseId) return;
  if (await runningJob(jobId)) return;

  const current = await getCourseBuildCourseById(courseBuildCourseId);
  if (!current || current.status === 'READY') return;
  if (!(await discardOrphanCourse(jobId, organizationId, courseId))) return;

  const after = await getCourseBuildCourseById(courseBuildCourseId);
  if (after && after.status !== 'READY' && after.courseId === courseId) {
    await updateCourseBuildCourse(courseBuildCourseId, { courseId: null });
  }
}

/**
 * Writes a course row only while its build is RUNNING, in the transaction that holds the build's row lock. Returns
 * null when the build had ended.
 */
async function updateRunningCourseBuildCourse(
  jobId: string,
  courseBuildCourseId: string,
  patch: Parameters<typeof updateCourseBuildCourse>[1]
): Promise<TCourseBuildCourse | null> {
  return withRunningCourseBuildJob(jobId, (tx) => updateCourseBuildCourse(courseBuildCourseId, patch, tx));
}

/**
 * Soft-deletes a course created by a build that was canceled or reaped while the course was being published, and
 * deletes the practice pages stored for it. Returns whether the course is confirmed gone, an already-deleted course
 * counting as gone, and logs a failure so the caller keeps the id for the next attempt.
 */
async function discardOrphanCourse(jobId: string, organizationId: string, courseId: string): Promise<boolean> {
  try {
    await discardBuiltCourse(organizationId, courseId);

    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === ErrorCodes.COURSE_NOT_FOUND) return true;

    console.error('course-build.orphan_course_delete_failed', { jobId, courseId, error: String(error) });

    return false;
  }
}

/**
 * Emails the admin who started the build once, when it ends, with every course it created (a system email). Never fails
 * the build: the courses exist either way.
 */
async function emailCoursesReady(job: TCourseBuildJob, courses: TCourseBuildCourse[]) {
  try {
    const [profile, organization] = await Promise.all([
      getProfileById(job.profileId),
      getOrganizationById(job.organizationId)
    ]);
    if (!profile?.email || !organization) return;

    const appUrl = getAppBaseUrl();
    const sourceSite = new URL(scopeOf(job).websiteUrl).hostname;
    const readyCourses = courses.map((course) => ({
      title: course.title,
      url: `${appUrl}/courses/${course.courseId}`
    }));
    await enqueueEmailSend(
      {
        kind: 'template',
        template: 'courseBuildReady',
        to: profile.email,
        fields: { orgName: organization.name, sourceSite, courses: readyCourses },
        organizationId: job.organizationId
      },
      { idempotencyKey: `course-build-ready:${job.id}` }
    );
  } catch (error) {
    console.error('course-build.ready_email_failed', { jobId: job.id, error: String(error) });
  }
}

/**
 * A course whose write, finish or export failed for good: the budget its stage held is freed and the build goes on with
 * the other courses. Only an unfinished course of a running build is failed, so a course that is ready, or was failed
 * by a cancel, keeps its outcome. A workspace course its export had already created is deleted, because it was never
 * filled; the row keeps its id until the deletion succeeds, so a retry finishes the cleanup instead of orphaning it.
 */
export async function failCourseBuildCourse(jobId: string, courseBuildCourseId: string, error: unknown) {
  await releaseCourseBuildReservations(jobId, reservationHolder({ courseBuildCourseId }));
  await releaseCourseBuildReservations(jobId, visualsHolder({ courseBuildCourseId }));
  const failure = errorOf(error);
  const failed = await withRunningCourseBuildJob(jobId, async (tx, job) => {
    const row = await getCourseBuildCourseById(courseBuildCourseId, tx);
    if (!row || row.jobId !== jobId) return null;
    if (row.status === 'READY') return { orphanCourseId: null, organizationId: job.organizationId };

    const orphanCourseId = row.courseId;
    if (row.status !== 'FAILED') {
      await updateCourseBuildCourse(courseBuildCourseId, { status: 'FAILED', error: failure }, tx);
    }

    return { orphanCourseId, organizationId: job.organizationId };
  });
  if (!failed) return;

  if (failed.orphanCourseId) {
    if (!(await discardOrphanCourse(jobId, failed.organizationId, failed.orphanCourseId))) return;

    const current = await getCourseBuildCourseById(courseBuildCourseId);
    if (current && current.status !== 'READY' && current.courseId === failed.orphanCourseId) {
      await withRunningCourseBuildJob(jobId, (tx) =>
        updateCourseBuildCourse(courseBuildCourseId, { courseId: null }, tx)
      );
    }
  }
  await settleCourses(jobId);
}

/** Stops a build at its next stage. Courses already created stay; unfinished ones are failed as canceled. */
export async function cancelCourseBuild(jobId: string): Promise<void> {
  const canceled = await cancelCourseBuildJob(jobId);
  if (canceled) await recordCourseBuildResult(jobId, canceled.endedStage);
}

/**
 * A discover, understand or plan stage that failed for good ends the build. A build still pending, whose discovery
 * failed before claiming it, is claimed first so it can be ended.
 */
export async function failCourseBuild(jobId: string, error: unknown) {
  await claimCourseBuildJob(jobId);
  const ended = await finishJob(jobId, 'FAILED', error);
  if (!ended) await settleFailedBuild(jobId);
}

/** What the dashboard shows of a build: no costs, prompts or page content. */
export interface CourseBuildSummary {
  id: string;
  status: TCourseBuildJob['status'];
  stage: TCourseBuildJob['stage'];
  createdAt: string;
  finishedAt: string | null;
  /** Why nothing was built, when the gate stopped the build. */
  gateReason: string | null;
  sources: Array<{ kind: string; url: string; status: string; pagesRead: number; outcome: string | null }>;
  courses: Array<{
    id: string;
    title: string;
    status: TCourseBuildCourse['status'];
    sectionsWritten: number;
    sectionsTotal: number;
    courseId: string | null;
    /** What the course was made from; see `COURSE_BUILD_COURSE_BASES`. */
    basis: TCourseBuildCourseBasis;
  }>;
}

/** The basis a course's plan names; a plan that names none was taught from documentation. */
function courseBasisOf(course: TCourseBuildCourse): TCourseBuildCourseBasis {
  const { basis } = course.plan;

  return isCourseBasis(basis) ? basis : 'documentation';
}

async function summaryOf(job: TCourseBuildJob): Promise<CourseBuildSummary> {
  const [sources, courses] = await Promise.all([listCourseBuildSources(job.id), listCourseBuildCourses(job.id)]);
  const { gate } = job;

  return {
    id: job.id,
    status: job.status,
    stage: job.stage,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
    gateReason: gate && !gate.passed ? (gate.reason ?? null) : null,
    sources: sources.map((source) => ({
      kind: source.kind,
      url: source.url,
      status: source.status,
      pagesRead: source.pagesRead,
      outcome: source.outcome
    })),
    courses: courses.map((course) => ({
      id: course.id,
      title: course.title,
      status: course.status,
      sectionsWritten: course.sectionsWritten,
      sectionsTotal: course.sectionsTotal,
      courseId: course.courseId,
      basis: courseBasisOf(course)
    }))
  };
}

export async function getCourseBuildSummary(jobId: string): Promise<CourseBuildSummary | null> {
  const job = await getCourseBuildJobById(jobId);

  return job ? summaryOf(job) : null;
}

/** The organisation's most recent build, for the Courses page. */
export async function getLatestCourseBuildSummary(organizationId: string): Promise<CourseBuildSummary | null> {
  const job = await getLatestCourseBuildJob(organizationId);

  return job ? summaryOf(job) : null;
}
