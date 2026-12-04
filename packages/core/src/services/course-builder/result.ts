import {
  COURSE_BUILDER_ROLES,
  LEARNING_PACKAGE_VERSION,
  prepareCorpus,
  type CompletenessReport,
  resolveRoleModels,
  rungOf,
  type Corpus,
  type CorpusPage,
  type CoursePlan,
  type DiscoveredSource,
  type FinishedCourse,
  type PackageCourse,
  type ReadSourceStage,
  type SourceOutcome,
  type SourcePage,
  type WrittenCourse
} from '@cio/course-builder';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  getCourseBuildCourseById,
  getCourseBuildJobById,
  getCourseBuildResultByJobId,
  getCourseBuildStarterMode,
  listCourseBuildCourses,
  listCourseBuildPages,
  listCourseBuildSources,
  listCourseImportDraftWarnings,
  reapStalledCourseBuildJobs,
  updateCourseBuildCourse,
  upsertCourseBuildResult,
  withCourseBuildResultLock
} from '@cio/db/queries/course-build';
import { discardBuiltCourse } from './publish';
import type {
  CourseBuildResultCourse,
  CourseBuildResultPage,
  CourseBuildResultPageTheme,
  CourseBuildResultSource,
  CourseBuildRoleModel,
  TCourseBuildCourse,
  TCourseBuildJob,
  TCourseBuildPage,
  TCourseBuildSource,
  TCourseBuildStoredPlan,
  TNewCourseBuildResult
} from '@cio/db/types';
import type { TCourseImportDraftWarning } from '@cio/utils/validation';

import { isPage } from './export';
import { ZStoredPageTheme } from './html-pages';

/** The most pages one result row lists; a build that read more records how many it left out. */
const RESULT_PAGES = 300;

export interface CourseBuildResultInput {
  job: TCourseBuildJob;
  sources: TCourseBuildSource[];
  courses: TCourseBuildCourse[];
  pages: TCourseBuildPage[];
  /** The stage the build was in when it ended: the job's own stage is `done` by then. */
  endedStage: TCourseBuildJob['stage'];
  /** Where the build was started from, when that is known. */
  startedVia: string | null;
  /** The warnings of the course import drafts its ready courses were published from, by draft id. */
  draftWarnings?: Record<string, TCourseImportDraftWarning[]>;
}

interface StoredSourceMap {
  needsConfirmation?: unknown[];
}

const COURSE_STAGES = ['write', 'finish', 'export'] as const;

function hostOfUrl(url: string | null | undefined): string | null {
  if (!url) return null;

  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function secondsBetween(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;

  return Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
}

/** The cost of one course's own stages, under its `<stage>:<position>:<role>` keys. */
export function courseCostUsd(costByRole: Record<string, number>, position: number): number {
  const prefixes = COURSE_STAGES.map((stage) => `${stage}:${position + 1}:`);

  return Object.entries(costByRole).reduce(
    (total, [key, cost]) => (prefixes.some((prefix) => key.startsWith(prefix)) ? total + cost : total),
    0
  );
}

function courseSeconds(secondsByStage: Record<string, number>, position: number): Record<string, number> {
  const seconds: Record<string, number> = {};
  for (const stage of COURSE_STAGES) {
    const value = secondsByStage[`${stage}:${position + 1}`];
    if (value !== undefined) seconds[stage] = value;
  }

  return seconds;
}

/** The exercises a course is published with: a section's check, its final quiz and its practice tasks. */
function exercisesOf(course: PackageCourse | null): { exercises: number; questions: number } {
  if (!course?.sections) return { exercises: 0, questions: 0 };

  const checks = course.sections.filter((section) => section.check.length).length;
  const questions =
    course.sections.reduce((total, section) => total + section.check.length, 0) +
    course.finalQuiz.length +
    course.practiceTasks.length;
  const exercises = checks + (course.finalQuiz.length ? 1 : 0) + (course.practiceTasks.length ? 1 : 0);

  return { exercises, questions };
}

function countOf(keys: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;

  return counts;
}

/**
 * A course's lesson blocks by type, with each page under `<block type>:<page kind>`, less the blocks and pages its
 * import draft's warnings say the export dropped.
 */
function blocksByType(course: PackageCourse, warnings: TCourseImportDraftWarning[]): Record<string, number> {
  const counts = countOf(
    course.sections.flatMap((section) =>
      section.lessons.flatMap((lesson) =>
        lesson.blocks.map((block) => {
          if (block.type !== 'block') return block.type;

          const kind = isPage(block.blockType) ? (block.input as { kind?: unknown }).kind : undefined;

          return typeof kind === 'string' ? `${block.blockType}:${kind}` : block.blockType;
        })
      )
    )
  );
  for (const warning of warnings) {
    const { code, blockType } = warning;
    if (code !== 'lesson-block-dropped' && code !== 'page-dropped') continue;
    if (typeof blockType !== 'string' || !counts[blockType]) continue;

    counts[blockType] -= 1;
    if (!counts[blockType]) delete counts[blockType];
  }

  return counts;
}

function courseResult(
  course: TCourseBuildCourse,
  costByRole: Record<string, number>,
  secondsByStage: Record<string, number>,
  draftWarnings: Record<string, TCourseImportDraftWarning[]>
): CourseBuildResultCourse {
  const plan: TCourseBuildStoredPlan & Partial<Pick<CoursePlan, 'course' | 'sections'>> = course.plan;
  const written = (course.written ?? null) as WrittenCourse | null;
  const finished = (course.finished ?? null) as FinishedCourse | null;
  const built = finished?.course ?? written?.course ?? null;
  const sections = built?.sections ?? plan.sections ?? [];
  const lessons = sections.reduce((total, section) => total + section.lessons.length, 0);
  const outlineCounts =
    !built && !plan.sections && plan.basis === 'outline'
      ? { sections: plan.sectionsTotal ?? 0, lessons: plan.lessonsTotal ?? 0 }
      : null;
  const conformance = written?.conformance;
  const check = finished?.check;
  const { exercises, questions } = exercisesOf(built);
  const writtenReinforcement = written?.reinforcement;
  const writtenVisuals = written?.visuals;
  const warnings = course.courseImportDraftId ? draftWarnings[course.courseImportDraftId] : undefined;

  return {
    position: course.position,
    title: course.title,
    status: course.status,
    basis: plan.basis ?? null,
    valid: finished?.valid ?? null,
    sections: sections.length > 0 ? sections.length : (outlineCounts?.sections ?? 0),
    lessons: lessons > 0 ? lessons : (outlineCounts?.lessons ?? 0),
    exercises,
    questions,
    sourcePages: plan.course?.pageIds?.length ?? null,
    sourceCharacters: plan.sourceChars ?? null,
    estimateUsd: plan.estimateUsd ?? null,
    costUsd: courseCostUsd(costByRole, course.position),
    secondsByStage: courseSeconds(secondsByStage, course.position),
    conformance: conformance
      ? {
          rewritten: conformance.rewritten?.length ?? 0,
          offSpec: (conformance.lessons ?? []).filter((lesson) => lesson.failures.length > 0).length
        }
      : null,
    claims: check ? { total: check.claims, unchecked: check.unchecked, flaggedByKind: check.issuesByKind ?? {} } : null,
    removedItems: finished?.removedItems?.length ?? 0,
    removedByKind: countOf((finished?.removedItems ?? []).map((item) => item.kind)),
    gaps: finished?.gaps?.length ?? 0,
    blocksByType: finished ? blocksByType(finished.course, warnings ?? []) : null,
    pageEntriesLeftOut: (warnings ?? []).flatMap(({ code, blockType, entriesLeftOut }) =>
      code === 'page-entries-left-out' && typeof blockType === 'string' && typeof entriesLeftOut === 'number'
        ? [{ blockType, left: entriesLeftOut }]
        : []
    ),
    reinforcement:
      writtenReinforcement || finished?.reinforcement
        ? {
            written: writtenReinforcement
              ? { questions: writtenReinforcement.questions.length, terms: writtenReinforcement.terms.length }
              : null,
            placed: finished?.reinforcement ?? null
          }
        : null,
    visuals: writtenVisuals
      ? {
          written: writtenVisuals.visuals.length,
          dropped: writtenVisuals.dropped.length,
          skippedSections: writtenVisuals.skippedSections.length,
          placed: finished?.visuals ?? { tryit: 0, challenge: 0, parts: 0 }
        }
      : null,
    exportWarnings: warnings ? countOf(warnings.map((warning) => String(warning.code))) : null,
    errorCode: course.error?.code ?? null
  };
}

function sourceResult(source: TCourseBuildSource): CourseBuildResultSource {
  const completeness = (source.completeness ?? {}) as { declared?: number | null; status?: string };

  return {
    kind: source.kind,
    host: hostOfUrl(source.url),
    outcome: source.outcome,
    pagesRead: source.pagesRead,
    pagesDeclared: completeness.declared ?? null,
    completeness: completeness.status ?? null
  };
}

function pathOf(url: string): string {
  try {
    const parsed = new URL(url);

    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '';
  }
}

/** The corpus the build's plan was made from, rebuilt from the stored rows, so a page's words and exclusion are real. */
function corpusOf(sources: TCourseBuildSource[], pages: TCourseBuildPage[], preferredLocale: string): Corpus {
  const reads: ReadSourceStage[] = sources
    .filter((source) => source.status === 'READ')
    .map((source) => ({
      source: source.source as unknown as DiscoveredSource,
      outcome: (source.outcome ?? 'read') as SourceOutcome,
      pages: pages.filter((row) => row.sourceId === source.id).map((row) => row.page as unknown as SourcePage),
      media: {},
      completeness: (source.completeness ?? {}) as unknown as CompletenessReport,
      readAt: source.readAt ?? source.updatedAt
    }));

  return prepareCorpus(reads, preferredLocale).corpus;
}

function pageResult(
  row: TCourseBuildPage,
  source: TCourseBuildSource | undefined,
  corpusPage: CorpusPage | undefined
): CourseBuildResultPage {
  const page = row.page as unknown as SourcePage;

  return {
    kind: source?.kind ?? 'unknown',
    host: hostOfUrl(source?.url ?? page.url),
    path: pathOf(page.url),
    title: page.title,
    words: corpusPage?.wordCount ?? 0,
    blocks: corpusPage?.blocks.length ?? 0,
    rung: corpusPage ? rungOf(corpusPage) : 0,
    representation: page.content?.format ?? null,
    teachable: corpusPage ? !corpusPage.excluded && !corpusPage.referenceOnly : false,
    referenceOnly: corpusPage?.referenceOnly ?? false,
    excluded: corpusPage?.excluded ?? null
  };
}

/** The build's pages in read order, capped at `RESULT_PAGES`; their text stays in `course_build_page`. */
function pagesOf(
  sources: TCourseBuildSource[],
  pages: TCourseBuildPage[],
  corpus: Corpus | null
): CourseBuildResultPage[] {
  if (!corpus) return [];

  const corpusPages = new Map(corpus.pages.map((page) => [page.pageId, page]));
  const sourcesById = new Map(sources.map((source) => [source.id, source]));

  return pages
    .slice(0, RESULT_PAGES)
    .map((row) =>
      pageResult(row, sourcesById.get(row.sourceId), corpusPages.get((row.page as unknown as SourcePage).id))
    );
}

/** Where the build's page theme came from; null when none was needed or started, or a design was cut short. */
function pageThemeResult(stored: unknown): CourseBuildResultPageTheme | null {
  const parsed = ZStoredPageTheme.safeParse(stored);
  if (!parsed.success || parsed.data.state === 'designing') return null;

  if (parsed.data.state === 'default') {
    const { reason, attempts } = parsed.data;

    return {
      source: 'default',
      reason,
      attempts: attempts ?? null,
      contractVersion: null,
      cssBytes: null,
      model: null,
      direction: null
    };
  }

  const { theme, reusedFrom } = parsed.data;

  return {
    source: reusedFrom ? 'reused' : 'generated',
    reason: null,
    attempts: reusedFrom ? null : theme.attempts,
    contractVersion: theme.contractVersion,
    cssBytes: new TextEncoder().encode(theme.css).length,
    model: theme.model,
    direction: theme.direction ?? null
  };
}

function modelsByRole(): Record<string, CourseBuildRoleModel> {
  const configured = resolveRoleModels();

  return Object.fromEntries(
    COURSE_BUILDER_ROLES.map((role) => {
      const roleModel = configured[role];

      return [role, { model: roleModel.model, effort: roleModel.effort }];
    })
  );
}

/**
 * The analytics row of one ended build: flat columns for what people filter and aggregate on, and jsonb breakdowns for
 * what they read inside a row. Carries no page bodies, prompts or profile ids.
 */
export function courseBuildResultRow(input: CourseBuildResultInput): TNewCourseBuildResult {
  const { job, sources, courses, pages, endedStage, startedVia, draftWarnings = {} } = input;
  const { scope, gate } = job;
  const sourceMap = (job.sourceMap ?? {}) as StoredSourceMap;
  const courseList = job.courseList ?? {};
  const coverage = courseList.coverage ?? {};
  const courseResults = courses.map((course) =>
    courseResult(course, job.costByRole, job.secondsByStage, draftWarnings)
  );
  const corpus = pages.length ? corpusOf(sources, pages, scope.locale) : null;
  const ready = courseResults.filter((course) => course.status === 'READY');
  const setAside =
    courseList.setAside ??
    (courseList.droppedForBudget ?? []).map((title) => ({ title, sections: 0, estimateUsd: null }));
  const total = (pick: (course: CourseBuildResultCourse) => number) =>
    ready.reduce((sum, course) => sum + pick(course), 0);

  return {
    organizationId: job.organizationId,
    jobId: job.id,
    status: job.status,
    endedStage,
    gatePassed: gate?.passed ?? null,
    gateReason: gate?.reason ?? null,
    errorCode: job.error?.code ?? null,
    startedVia,
    siteHost: hostOfUrl(scope.websiteUrl),
    locale: scope.locale,
    coursesAsked: scope.courseCount,
    budgetUsd: scope.budgetUsd,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    durationSeconds: secondsBetween(job.startedAt, job.finishedAt),
    sourcesFound: sources.length,
    sourcesRead: sources.filter((source) => source.status === 'READ').length,
    sourcesFailed: sources.filter((source) => source.status === 'FAILED').length,
    sourcesHeld: sourceMap.needsConfirmation?.length ?? 0,
    pagesRead: sources.reduce((sum, source) => sum + source.pagesRead, 0),
    teachablePages: gate?.teachablePages ?? null,
    teachableWords: gate?.words ?? null,
    coursesPlanned: courseList.plannedCount ?? courses.length,
    coursesSetAside: setAside.length,
    planPagesUsed: coverage.used?.length ?? null,
    planPagesExcluded: coverage.excluded?.length ?? null,
    planPagesUnplaced: coverage.unplaced?.length ?? null,
    coursesReady: ready.length,
    coursesFailed: courseResults.filter((course) => course.status === 'FAILED').length,
    sections: total((course) => course.sections),
    lessons: total((course) => course.lessons),
    exercises: total((course) => course.exercises),
    questions: total((course) => course.questions),
    costUsd: job.costUsd,
    sources: sources.map(sourceResult),
    pages: pagesOf(sources, pages, corpus),
    pagesTruncated: Math.max(0, pages.length - RESULT_PAGES),
    setAside,
    courses: courseResults,
    costByRole: job.costByRole,
    secondsByStage: job.secondsByStage,
    usageByRole: job.usageByRole,
    models: modelsByRole(),
    pageTheme: pageThemeResult(job.pageTheme),
    corpusLocale: corpus?.locale ?? null,
    learningPackageVersion: LEARNING_PACKAGE_VERSION
  };
}

/** Stores a build's result from its current rows; throws when it cannot. */
async function writeCourseBuildResult(
  jobId: string,
  endedStage: TCourseBuildJob['stage'] | undefined,
  dbClient: DbOrTxClient
): Promise<void> {
  const job = await getCourseBuildJobById(jobId, dbClient);
  if (!job) return;

  const [sources, courses, pages, starterMode] = await Promise.all([
    listCourseBuildSources(jobId, dbClient),
    listCourseBuildCourses(jobId, dbClient),
    listCourseBuildPages(jobId, dbClient),
    getCourseBuildStarterMode(jobId, dbClient)
  ]);
  const startedVia = starterMode ? 'onboarding' : null;
  const draftWarnings = await listCourseImportDraftWarnings(
    courses.flatMap((course) => (course.courseImportDraftId ? [course.courseImportDraftId] : [])),
    dbClient
  );
  const row = courseBuildResultRow({
    job,
    sources,
    courses,
    pages,
    endedStage: endedStage ?? job.stage,
    startedVia,
    draftWarnings
  });

  await upsertCourseBuildResult(row, dbClient);
}

/**
 * Records the result row of a build that has ended, whatever ended it. Never throws and never changes how the build
 * ends: a failure here is logged and the build's own outcome stands.
 */
export async function recordCourseBuildResult(jobId: string, endedStage?: TCourseBuildJob['stage']): Promise<void> {
  try {
    await withCourseBuildResultLock(jobId, () => writeCourseBuildResult(jobId, endedStage, db));
  } catch (error) {
    console.error('course-build.result_record_failed', { jobId, error: String(error) });
  }
}

/**
 * Records an ended build's result again, keeping the stage it ended in, so spend that settled after the build ended
 * (a request already sent when it was canceled) reaches the result. Does nothing while the build runs, or before its
 * result was first recorded. Never throws. Serialized with the first write per build, so a stale snapshot cannot
 * overwrite a newer one.
 */
export async function refreshEndedCourseBuildResult(jobId: string): Promise<void> {
  try {
    await withCourseBuildResultLock(jobId, async () => {
      const job = await getCourseBuildJobById(jobId);
      if (!job || job.status === 'PENDING' || job.status === 'RUNNING') return;

      const recorded = await getCourseBuildResultByJobId(jobId);
      if (!recorded) return;

      await writeCourseBuildResult(jobId, recorded.endedStage, db);
    });
  } catch (error) {
    console.error('course-build.result_refresh_failed', { jobId, error: String(error) });
  }
}

/**
 * Fails the builds that stopped moving (`reapStalledCourseBuildJobs`) and records each one's result in the same
 * transaction, so a build is never closed without its result; when a result cannot be written nothing is reaped, and
 * the next sweep tries again. Unfinished workspace courses are deleted after the transaction commits, so a failed
 * deletion never rolls back the reap; a failure is logged and the next sweep tries again. Returns the reaped builds
 * with the stage each was in.
 */
export async function reapStalledCourseBuilds(
  staleBeforeIso: string,
  queuedJobIds: string[]
): Promise<Awaited<ReturnType<typeof reapStalledCourseBuildJobs>>> {
  const stalled = await db.transaction(async (tx) => {
    const rows = await reapStalledCourseBuildJobs(staleBeforeIso, queuedJobIds, tx);
    for (const row of rows) await writeCourseBuildResult(row.id, row.stage, tx);

    return rows;
  });

  for (const row of stalled) {
    for (const course of row.courses) await discardReapedCourse(row.id, row.organizationId, course);
  }

  return stalled;
}

/**
 * Deletes one unfinished workspace course a reaped build left behind, then drops its id from the row so the next
 * sweep stops retrying it. Skips rows that became ready meanwhile, and never throws: one failure here must not stop
 * the sweep from cleaning the other reaped courses, so it logs and leaves the id for the next sweep.
 */
async function discardReapedCourse(
  jobId: string,
  organizationId: string,
  course: { id: string; courseId: string }
): Promise<void> {
  try {
    await discardBuiltCourse(organizationId, course.courseId);
  } catch (error) {
    if (!(error instanceof AppError && error.code === ErrorCodes.COURSE_NOT_FOUND)) {
      console.error('course-build.reaped_course_delete_failed', {
        jobId,
        courseId: course.courseId,
        error: String(error)
      });

      return;
    }
  }

  try {
    const current = await getCourseBuildCourseById(course.id);
    if (current && current.status !== 'READY' && current.courseId === course.courseId) {
      await updateCourseBuildCourse(course.id, { courseId: null });
    }
  } catch (error) {
    console.error('course-build.reaped_course_id_clear_failed', {
      jobId,
      courseId: course.courseId,
      error: String(error)
    });
  }
}
