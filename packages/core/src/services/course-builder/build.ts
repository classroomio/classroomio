import {
  affordablePlans,
  courseBriefs,
  courseCostEstimateUsd,
  buildReport,
  coursePackage,
  discoverSources,
  finishStage,
  packageLabels,
  planStage,
  prepareCorpus,
  readStage,
  RoutedClient,
  sourceResults,
  storedImages,
  cardSource,
  understandStage,
  writeStage,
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
  type WrittenCourse
} from '@cio/course-builder';
import type { CompletenessReport } from '@cio/course-builder';
import type { CourseBuildTokenTotals } from '@cio/db/schema';
import {
  addCourseBuildJobCost,
  cancelCourseBuildJob,
  claimCourseBuildJob,
  countUnfinishedCourseBuildSources,
  createCourseBuildCourses,
  createCourseBuildJob,
  createCourseBuildSources,
  getCourseBuildCourseById,
  getCourseBuildJobById,
  getCourseBuildMainPageLocale,
  getCourseBuildSourceById,
  getLatestCourseBuildJob,
  hasActiveCourseBuildJob,
  incrementCourseBuildSectionsWritten,
  listCourseBuildCourses,
  listCourseBuildPages,
  getCourseBuildStarterMode,
  listCourseBuildSources,
  replaceCourseBuildSourcePages,
  setCourseBuildPageCards,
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
import { deleteCourse } from '../course/course';
import { captionsProviderFor, extractPdfText } from './read-media';
import {
  createLastResortCourse,
  discoveryStopReason,
  isCourseBasis,
  lastResortReasonOf,
  type LastResortRequest
} from './last-resort';
import { publishPackageCourse } from './publish';
import { recordCourseBuildResult } from './result';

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
/** Cards in flight at once for one source; several sources are carded at the same time. */
const SOURCE_CARD_CONCURRENCY = 48;

type StoredSourceMap = Omit<SourceMap, 'sources'>;

function namedError(code: string, message: string): Error {
  const error = new Error(message);
  error.name = code;

  return error;
}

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

/** A model client for one stage, with what earlier stages spent counted against the build's budget. */
function stageClient(host: CourseBuildHost, job: TCourseBuildJob): RoutedClient {
  return new RoutedClient({
    apiKey: host.apiKey,
    budget: { limitUsd: scopeOf(job).budgetUsd, spentUsd: job.costUsd }
  });
}

/** The tokens a stage's requests used, per role, as the job accumulates them under `<stage>:<role>`. */
function usageOf(entries: UsageEntry[]): Record<string, CourseBuildTokenTotals> {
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
  }

  return usage;
}

/**
 * Records one stage run's spend on the job and in `ai_token_usage`. Build usage is recorded but never counts toward
 * the organisation's AI balance (`prd/course-builder/README.md` §8).
 */
async function recordSpend(job: TCourseBuildJob, stage: string, startedAt: number, client: RoutedClient | null) {
  const entries = client?.ledger.entries ?? [];
  const byRole = Object.fromEntries(
    Object.entries(client?.ledger.byRole() ?? {}).map(([role, row]) => [role, row.costUsd])
  );
  const usageByRole = usageOf(entries);
  const costUsd = client?.ledger.totalCostUsd ?? 0;
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  await addCourseBuildJobCost(job.id, stage, { costUsd, byRole, seconds, usageByRole });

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

async function loadReads(jobId: string): Promise<ReadSourceStage[]> {
  const [sources, pages] = await Promise.all([listCourseBuildSources(jobId), listCourseBuildPages(jobId)]);

  return sources
    .filter((source) => source.status === 'READ')
    .map((source) => {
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
        ...(error ? { error: errorOf(error) } : {})
      },
      tx
    );

    return { ended, endedStage: running.stage };
  });
  if (!ending?.ended) return null;

  if (status === 'FAILED') {
    const courses = await listCourseBuildCourses(jobId);
    const unfinished = courses.filter((course) => course.courseId && course.status !== 'READY');
    await Promise.all(unfinished.map((course) => discardOrphanCourse(jobId, course.courseId!)));
  }

  await recordCourseBuildResult(jobId, ending.endedStage);

  return ending.ended;
}

/** The stage a build is in just before it ends: ending it moves the job to `done`. Returns null when it cannot be read. */
async function stageBeforeEnding(jobId: string): Promise<TCourseBuildJob['stage'] | null> {
  try {
    const job = await getCourseBuildJobById(jobId);

    return job?.stage ?? null;
  } catch (error) {
    console.error('course-build.result_stage_read_failed', { jobId, error: String(error) });

    return null;
  }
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
  if ((await listCourseBuildCourses(jobId)).length) return;

  try {
    const organization = await getOrganizationById(job.organizationId);
    const sourceMap = (job.sourceMap ?? {}) as unknown as Partial<StoredSourceMap>;
    const scope = scopeOf(job);
    const productName = organization?.name || sourceMap.siteTitle || new URL(scope.websiteUrl).hostname;
    const homepageDescription =
      request.homepageDescription ?? homepageLineOf(sourceMap.siteTitle, productName, request);
    await updateRunningCourseBuildJob(jobId, { stage: 'export' });
    const outlineRequest = { ...request, homepageDescription };
    const createdVia = await createdViaOf(jobId);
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
    await updateCourseBuildJob(job.id, {
      status: 'FAILED',
      stage: 'done',
      finishedAt: new Date().toISOString(),
      error: errorOf(error)
    });
    await recordCourseBuildResult(job.id, job.stage);
    throw error;
  }

  return job;
}

/**
 * Finds the product site and documentation sources, stores them, and enqueues one read per source. A retry of a
 * discovery that already stored its sources only queues the reads of sources still pending.
 */
export async function runCourseBuildDiscover(jobId: string, host: CourseBuildHost): Promise<void> {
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
 * A signal that aborts a read at its deadline, plus a short grace, or as soon as the build leaves RUNNING. Call
 * `release` once the read has ended.
 */
function readAbortSignal(jobId: string, deadlineAt: number): { signal: AbortSignal; release: () => void } {
  const controller = new AbortController();
  const deadline = setTimeout(
    () => controller.abort(new Error('The read passed its deadline')),
    deadlineAt - Date.now() + READ_ABORT_GRACE_MS
  );
  const poll = setInterval(() => {
    void runningJob(jobId)
      .then((job) => {
        if (!job) controller.abort(new Error('The build is no longer running'));
      })
      .catch(() => undefined);
  }, READ_STATUS_POLL_MS);
  deadline.unref?.();
  poll.unref?.();

  return {
    signal: controller.signal,
    release: () => {
      clearTimeout(deadline);
      clearInterval(poll);
    }
  };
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

/** Reads one source and stores its pages. */
export async function runCourseBuildRead(jobId: string, sourceId: string, host: CourseBuildHost): Promise<void> {
  const job = await runningJob(jobId);
  const sourceRow = await getCourseBuildSourceById(sourceId);
  if (!job || !sourceRow || sourceRow.jobId !== jobId) return;

  const scope = scopeOf(job);
  const source = sourceRow.source as unknown as DiscoveredSource;
  const sourceMap = (job.sourceMap ?? {}) as unknown as StoredSourceMap;
  const captureImage = host.captureImage;
  await updateCourseBuildSource(sourceId, { status: 'READING', pagesRead: 0 });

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
  const abort = readAbortSignal(jobId, deadlineAt);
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
      siblingRoots: siblingSources.map((entry) => entry.url),
      extractPdf: extractPdfText,
      captionsFor: captionsProviderFor(job.organizationId, job.profileId, captionLanguages(jobId, scope.locale)),
      captureImage: captureImage ? (imageUrl) => captureImage(imageUrl, job.organizationId) : undefined,
      onPage: () => {
        pagesRead += 1;
        if (Date.now() - lastWrite < PROGRESS_WRITE_MS) return;

        lastWrite = Date.now();
        void updateCourseBuildSource(sourceId, { pagesRead }).catch(() => undefined);
      }
    })
  ).finally(abort.release);

  const pageRows = read.pages.map((page, position) => ({
    jobId,
    sourceId,
    url: page.url,
    position,
    page: page as unknown as Record<string, unknown>,
    media: (read.media[page.id] ?? null) as unknown as Record<string, unknown> | null
  }));
  const stored = await withRunningCourseBuildJob(jobId, async (tx) => {
    await replaceCourseBuildSourcePages(sourceId, pageRows, tx);

    return true;
  });
  if (!stored) return;

  await cardReadSource(job, sourceRow, source, read, host);
  const settled = await withRunningCourseBuildJob(jobId, async (tx) => {
    await updateCourseBuildSource(
      sourceId,
      {
        status: 'READ',
        outcome: read.outcome,
        completeness: read.completeness as unknown as Record<string, unknown>,
        pagesRead: read.pages.length,
        readAt: read.readAt
      },
      tx
    );

    return true;
  });
  if (settled) await afterSourceSettled(job);
}

/**
 * Makes the page cards of a source that was just read, so they overlap the reads still running. The source stays
 * `READING` until its cards are stored, so the understand stage never starts while any source is being carded. Never
 * fails the read: the understand stage makes whatever card is missing.
 */
async function cardReadSource(
  job: TCourseBuildJob,
  sourceRow: { id: string; position: number },
  source: DiscoveredSource,
  read: Awaited<ReturnType<typeof readStage>>,
  host: CourseBuildHost
): Promise<void> {
  try {
    const current = await runningJob(job.id);
    if (!current) return;

    const client = stageClient(host, current);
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
      cardSource(client, stage, locale, { concurrency: SOURCE_CARD_CONCURRENCY, corpusLocale })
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

/** A read that failed for good: the source is recorded as failed and the build goes on with the others. */
export async function failCourseBuildRead(jobId: string, sourceId: string, error: unknown): Promise<void> {
  const job = await runningJob(jobId);
  if (!job) return;

  await updateCourseBuildSource(sourceId, { status: 'FAILED', error: errorOf(error) });
  await afterSourceSettled(job);
}

/** Builds the corpus and runs the gate; when it passes, makes page cards and the glossary. */
export async function runCourseBuildUnderstand(jobId: string, host: CourseBuildHost): Promise<void> {
  const job = await updateRunningCourseBuildJob(jobId, { stage: 'understand' });
  if (!job) return;

  const scope = scopeOf(job);
  const prepared = prepareCorpus(await loadReads(jobId), scope.locale);
  await updateRunningCourseBuildJob(jobId, { gate: prepared.gate as unknown as Record<string, unknown> });
  if (!prepared.gate.passed) {
    await endWithOutline(jobId, { reason: lastResortReasonOf(prepared.gate.reason) });
    return;
  }

  const client = stageClient(host, job);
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
  const sourceChars = briefs
    .flatMap((brief) => sourceResults(brief))
    .reduce((total, result) => total + result.blocks.reduce((sum, block) => sum + block.text.length, 0), 0);

  return { estimateUsd: courseCostEstimateUsd(plan, corpus), sourceChars };
}

/**
 * Plans the course list and each course's sections, then enqueues one write per course. A retry of a plan that already
 * stored its courses only queues the writes of courses still planned.
 */
export async function runCourseBuildPlan(jobId: string, host: CourseBuildHost): Promise<void> {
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
  const client = stageClient(host, job);
  const planned = await withSpend(job, 'plan', client, () =>
    planStage(client, { prepared, understanding, answers: scope.answers, courseCount: scope.courseCount })
  );

  const estimates = new Map(planned.plans.map((plan) => [plan, estimateOfPlan(plan, prepared.corpus)]));
  const remainingUsd = scope.budgetUsd - client.spentUsd;
  const { kept, dropped } = affordablePlans(planned.plans, remainingUsd, (plan) => estimates.get(plan)!.estimateUsd);
  const droppedForBudget = dropped.map((plan) => plan.title);
  const setAside = dropped.map((plan) => ({
    title: plan.title,
    sections: plan.sections.length,
    estimateUsd: estimates.get(plan)!.estimateUsd
  }));
  const courseList = { ...planned.courseList, droppedForBudget, setAside, plannedCount: planned.plans.length };

  if (!kept.length && dropped.length) {
    await updateRunningCourseBuildJob(jobId, { courseList: courseList as unknown as Record<string, unknown> });
    await finishJob(
      jobId,
      'FAILED',
      namedError('BUDGET_EXHAUSTED', 'The build budget could not cover any planned course')
    );
    return;
  }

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
      plan: storedPlan as unknown as Record<string, unknown>,
      sectionsTotal: plan.sections.length
    };
  });
  const rows = await withRunningCourseBuildJob(jobId, async (tx) => {
    await updateRunningCourseBuildJob(
      jobId,
      { courseList: courseList as unknown as Record<string, unknown>, stage: 'write' },
      tx
    );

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

/** Writes one planned course. */
export async function runCourseBuildWrite(jobId: string, courseBuildCourseId: string, host: CourseBuildHost) {
  const context = await courseContext(jobId, courseBuildCourseId);
  if (!context) return;

  const { job, row } = context;
  const writing = await updateRunningCourseBuildCourse(jobId, row.id, { status: 'WRITING', sectionsWritten: 0 });
  if (!writing) return;

  const client = stageClient(host, job);
  const written = await withSpend(job, `write:${row.position + 1}`, client, () =>
    writeStage(client, {
      plan: row.plan as unknown as CoursePlan,
      corpus: context.prepared.corpus,
      glossary: context.understanding.glossary,
      fetchedAt: fetchedAtOf(context.reads),
      storedImages: host.captureImage ? storedImages(context.reads) : undefined,
      fetcher: host.fetcher,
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

/** Checks and repairs one written course, then merges sections left with fewer than 2 lessons. */
export async function runCourseBuildFinish(jobId: string, courseBuildCourseId: string, host: CourseBuildHost) {
  const context = await courseContext(jobId, courseBuildCourseId);
  if (!context?.row.written) return;

  const { job, row } = context;
  const plan = row.plan as unknown as CoursePlan;
  const otherCourseTitles = (await listCourseBuildCourses(jobId))
    .filter((course) => course.id !== row.id)
    .map((course) => course.title);
  const client = stageClient(host, job);
  const finished = await withSpend(job, `finish:${row.position + 1}`, client, () =>
    finishStage(client, {
      plan,
      corpus: context.prepared.corpus,
      glossary: context.understanding.glossary,
      fetchedAt: fetchedAtOf(context.reads),
      written: row.written as unknown as WrittenCourse,
      otherCourseTitles
    })
  );

  const exporting = await updateRunningCourseBuildCourse(jobId, row.id, {
    finished: finished as unknown as Record<string, unknown>,
    status: 'EXPORTING'
  });
  if (!exporting) return;

  await enqueue('export', job, { courseBuildCourseId: row.id });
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
  const client = stageClient(host, context.job);
  const language = context.prepared.corpus.locale;
  const labels = await withSpend(context.job, `export:${row.position + 1}`, client, () =>
    packageLabels(client, language)
  );
  const job = (await getCourseBuildJobById(jobId)) ?? context.job;
  const report = buildReport({
    sourceMap: (job.sourceMap ?? { needsConfirmation: [], skipped: [] }) as unknown as StoredSourceMap,
    sources: context.reads,
    prepared: context.prepared,
    finished: [finished],
    cost: { totalUsd: job.costUsd, byRole: job.costByRole },
    timings: {
      totalSeconds: Object.values(job.secondsByStage).reduce((sum, seconds) => sum + seconds, 0),
      byStage: job.secondsByStage
    }
  });
  if (!(await runningJob(jobId))) return;

  const pkg = coursePackage(finished.course, report, language, labels);
  const createdVia = await createdViaOf(jobId);
  const published = await publishPackageCourse({
    organizationId: job.organizationId,
    profileId: job.profileId,
    pkg,
    courseKey: finished.course.key,
    idempotencyKey: `course-build:${row.id}`,
    createdVia,
    existingCourseId: row.courseId,
    onCourseCreated: async (courseId) => {
      await updateCourseBuildCourse(row.id, { courseId });
    }
  });

  const ready = await updateRunningCourseBuildCourse(jobId, row.id, {
    status: 'READY',
    courseId: published.courseId,
    courseImportDraftId: published.courseImportDraftId
  });
  if (!ready) {
    await discardOrphanCourse(jobId, published.courseId);
    return;
  }

  await settleCourses(jobId);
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

/** Soft-deletes a course created by a build that was canceled or reaped while the course was being published. */
async function discardOrphanCourse(jobId: string, courseId: string): Promise<void> {
  try {
    await deleteCourse(courseId);
  } catch (error) {
    console.error('course-build.orphan_course_delete_failed', { jobId, courseId, error: String(error) });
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
    await enqueueEmailSend(
      {
        kind: 'template',
        template: 'courseBuildReady',
        to: profile.email,
        fields: {
          orgName: organization.name,
          sourceSite,
          courses: courses.map((course) => ({ title: course.title, url: `${appUrl}/courses/${course.courseId}` }))
        },
        organizationId: job.organizationId
      },
      { idempotencyKey: `course-build-ready:${job.id}` }
    );
  } catch (error) {
    console.error('course-build.ready_email_failed', { jobId: job.id, error: String(error) });
  }
}

/**
 * A course whose write, finish or export failed for good: the build goes on with the other courses. Only an unfinished
 * course of a running build is failed, so a course that is ready, or was failed by a cancel, keeps its outcome.
 */
export async function failCourseBuildCourse(jobId: string, courseBuildCourseId: string, error: unknown) {
  const running = await withRunningCourseBuildJob(jobId, async (tx) => {
    const row = await getCourseBuildCourseById(courseBuildCourseId, tx);
    if (row?.jobId === jobId && row.status !== 'READY' && row.status !== 'FAILED') {
      await updateCourseBuildCourse(courseBuildCourseId, { status: 'FAILED', error: errorOf(error) }, tx);
    }

    return true;
  });
  if (running) await settleCourses(jobId);
}

/** Stops a build at its next stage. Courses already created stay; unfinished ones are failed as canceled. */
export async function cancelCourseBuild(jobId: string): Promise<void> {
  const endedStage = await stageBeforeEnding(jobId);
  const canceled = await cancelCourseBuildJob(jobId);
  if (canceled) await recordCourseBuildResult(jobId, endedStage ?? 'done');
}

/**
 * A discover, understand or plan stage that failed for good ends the build. A build still pending, whose discovery
 * failed before claiming it, is claimed first so it can be ended.
 */
export async function failCourseBuild(jobId: string, error: unknown) {
  await claimCourseBuildJob(jobId);
  await finishJob(jobId, 'FAILED', error);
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
  const basis = (course.plan as { basis?: unknown } | null)?.basis;

  return isCourseBasis(basis) ? basis : 'documentation';
}

async function summaryOf(job: TCourseBuildJob): Promise<CourseBuildSummary> {
  const [sources, courses] = await Promise.all([listCourseBuildSources(job.id), listCourseBuildCourses(job.id)]);
  const gate = job.gate as { passed?: boolean; reason?: string } | null;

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
