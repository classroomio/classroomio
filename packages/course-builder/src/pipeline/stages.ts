import { buildCorpus, teachablePages } from '../corpus/corpus';
import { rungOf, rungOfPage, rungOfSourceKind } from '../corpus/rung';
import { EXCLUDED_PATH_SEGMENTS, pathSegmentGlobs } from '../corpus/exclude';
import type { Corpus, CorpusPage, Rung } from '../corpus/types';
import type { DiscoveredSource, DiscoveryFetcher, SourceMap } from '../discover/discover';
import { registrableDomain } from '../discover/brand';
import { withSignal } from '../fetch/abort';
import type { Fetcher } from '../fetch/types';
import { courseCapacity, DOCUMENTATION_SUFFICIENT_WORDS } from '../gate/capacity';
import { usefulnessGate, type GateResult } from '../gate/gate';
import { oembedInfo } from '../media/lesson-media';
import type { ChannelVideo } from '../media/youtube';
import {
  LEARNING_PACKAGE_VERSION,
  ZPackageCourse,
  type BuildReport,
  type Citation,
  type LearningPackage,
  type PackageCourse,
  type PackageLabels
} from '../package/schema';
import { lessonSources, sectionBriefs, type SectionBrief } from '../plan/briefs';
import { planCourseList, type CourseList, type OnboardingAnswers } from '../plan/course-list';
import { courseGlossary, planCourses, type CoursePlan } from '../plan/sections';
import type { PageMedia } from '../read/media';
import { readSource, type ReadSourceOptions } from '../read/read-source';
import type { PageRenderer, SourceOutcome } from '../read/types';
import type { CompletenessReport, SourcePage } from '../sources/types';
import {
  addAliases,
  buildGlossary,
  type AliasConflict,
  type GlossaryEntry,
  type ProductPage
} from '../understand/glossary';
import { ConcurrencyLimiter, sourceCardLimiter } from '../understand/card-limiter';
import { isPromotionalType, pageCards, type CardFailure, type CardRun, type PageCard } from '../understand/page-card';
import {
  checkCourse,
  DEFAULT_CHECK_CONCURRENCY,
  withCheckedCatalogueBlocks,
  type CheckContext
} from '../verify/check-course';
import { corpusBlockLookup } from '../verify/lookup';
import { mergeSmallSections, type SectionMerge } from '../verify/section-merges';
import { lessonTarget, type CheckIssue, type StructuredCaller } from '../verify/types';
import { writeCourse, type WriteCourseInput, type WrittenCourse } from '../write/course-writer';
import type { UncheckedLesson } from '../write/conform-section';
import {
  checkReinforcement,
  placeReinforcement,
  type PlacedReinforcement,
  type PlacedVisuals
} from '../write/reinforcement';
import { repairCourse, type RepairedCourse } from '../write/repair-course';
import { writerSourceChars, type CatalogueBlock, type CitedCaller } from '../write/section-writer';

export type BuildCaller = CitedCaller & StructuredCaller;

/** One source once read: everything later stages and the build report need from it. */
export interface ReadSourceStage {
  source: DiscoveredSource;
  outcome: SourceOutcome;
  pages: SourcePage[];
  media: Record<string, PageMedia>;
  completeness: CompletenessReport;
  readAt: string;
}

export interface ReadStageInput {
  source: DiscoveredSource;
  sourceMap: Pick<SourceMap, 'brandDomain' | 'siteTitle'>;
  fetcher: DiscoveryFetcher;
  renderer?: PageRenderer | null;
  locale: string;
  maxPages: number;
  deadlineAt?: number;
  captureImage?: (imageUrl: string, pageUrl: string) => Promise<string | null>;
  onPage?: () => void;
  signal?: AbortSignal;
  siblingRoots?: ReadSourceOptions['siblingRoots'];
  extractPdf?: ReadSourceOptions['extractPdf'];
  captionsFor?: ReadSourceOptions['captionsFor'];
}

/**
 * The paths the corpus never teaches (blog, legal, careers, community, release notes). The reader skips its own set on
 * the product site, which leaves blog articles to be judged by their markup.
 */
export const PRODUCT_SITE_EXCLUDE = pathSegmentGlobs(EXCLUDED_PATH_SEGMENTS);

/** Reads one discovered source. The product site's title is the name the relevance check looks for on other domains. */
export async function readStage(input: ReadStageInput): Promise<ReadSourceStage> {
  const brandDomain = input.sourceMap.brandDomain ?? registrableDomain(new URL(input.source.url).hostname);
  const result = await readSource({
    fetcher: input.fetcher,
    renderer: input.renderer,
    source: input.source,
    brandDomain,
    productNames: input.sourceMap.siteTitle ? [input.sourceMap.siteTitle] : [],
    preferredLocale: input.locale,
    maxPages: input.maxPages,
    siblingRoots: input.siblingRoots,
    extractPdf: input.extractPdf,
    captionsFor: input.captionsFor,
    deadlineAt: input.deadlineAt,
    captureImage: input.captureImage,
    onPage: input.onPage,
    signal: input.signal
  });

  return {
    source: input.source,
    outcome: result.outcome,
    pages: result.tree.pages,
    media: result.media,
    completeness: result.tree.completeness,
    readAt: result.tree.readAt
  };
}

export interface PreparedCorpus {
  corpus: Corpus;
  gate: GateResult;
  /** The product site's pages, as text: used to plan and to name features, never taught from. */
  productPages: ProductPage[];
}

function pageText(page: CorpusPage): string {
  return page.blocks.map((block) => block.text).join('\n');
}

/** Every source numbers its pages from 0; reading order across sources is source by source, in discovery order. */
function inReadingOrder(sources: ReadSourceStage[]): SourcePage[] {
  let offset = 0;

  return sources.flatMap((entry) => {
    const pages = entry.pages.map((page) => ({ ...page, order: offset + page.order }));
    offset += Math.max(-1, ...entry.pages.map((page) => page.order)) + 1;

    return pages;
  });
}

/** Documentation first, then product explanation, then media: the order a duplicate is resolved and pages are read in. */
function byRung(sources: ReadSourceStage[]): ReadSourceStage[] {
  return [...sources].sort((left, right) => rungOfSourceKind(left.source.kind) - rungOfSourceKind(right.source.kind));
}

/**
 * The rung of every page by id. A page read from several sources sits on the best (lowest) rung among them: the help
 * centre's copy of a page the product site also links is documentation.
 */
export function pageRungs(sources: ReadSourceStage[]): Map<string, Rung> {
  const rungs = new Map<string, Rung>();
  for (const entry of sources) {
    for (const page of entry.pages) {
      const rung = rungOfPage(page.url, entry.source.kind);
      const known = rungs.get(page.id);
      if (!known || rung < known) rungs.set(page.id, rung);
    }
  }

  return rungs;
}

/** The source each page was read from, by page id: the first source in rung order that read it. */
function pageSources(sources: ReadSourceStage[]): Map<string, string> {
  const sourceOf = new Map<string, string>();
  for (const entry of sources) {
    for (const page of entry.pages) if (!sourceOf.has(page.id)) sourceOf.set(page.id, entry.source.url);
  }

  return sourceOf;
}

/**
 * Builds one corpus from every source, each page tagged with its rung, and scores the material. No model call: a site
 * with nothing to teach stops here at no cost. The product site's pages stay in the corpus; `productPages` is also kept
 * as text, to plan and to name features. `options.locale` fixes the corpus language instead of choosing it.
 */
export function prepareCorpus(
  sources: ReadSourceStage[],
  locale: string,
  options: { corpusLocale?: string } = {}
): PreparedCorpus {
  const ordered = byRung(sources);
  const rungs = pageRungs(ordered);
  const sourceOf = pageSources(ordered);
  const corpus = buildCorpus(inReadingOrder(ordered), locale, { rungs, sourceOf, locale: options.corpusLocale });
  const gate = usefulnessGate(
    corpus.pages,
    sources.map((entry) => entry.outcome)
  );
  const productPages = corpus.pages
    .filter((page) => rungOf(page) === 2 && (!page.excluded || page.excluded === 'pricing'))
    .map((page) => ({ pageId: page.url, title: page.title, text: pageText(page) }));

  return { corpus, gate, productPages };
}

export interface Understanding {
  cards: PageCard[];
  cardFailures: CardFailure[];
  glossary: GlossaryEntry[];
  aliasConflicts: AliasConflict[];
}

export interface CardSourceOptions {
  concurrency?: number;
  signal?: AbortSignal;
  /** The corpus language when the host already knows it; else the source's own material decides. */
  corpusLocale?: string;
  /** Bounds card requests across sources carded at once; the process-wide `sourceCardLimiter` by default. */
  limiter?: ConcurrencyLimiter;
}

/**
 * Page cards for the pages of one source, made as soon as that source is read so they overlap the other sources'
 * reads. The source follows the merged corpus's rules: its labels are judged within the source, as the merged corpus
 * judges them, and its language is the known corpus language or the one its own words choose. A page only the merged
 * corpus keeps is carded by `understandStage`. Every source shares one limiter, so sources carded at once stay within
 * one request budget.
 */
export async function cardSource(
  caller: StructuredCaller,
  source: ReadSourceStage,
  locale: string,
  options: CardSourceOptions = {}
): Promise<CardRun> {
  const corpus = prepareCorpus([source], locale, { corpusLocale: options.corpusLocale }).corpus;

  return pageCards(caller, teachablePages(corpus), {
    concurrency: options.concurrency,
    signal: options.signal,
    limiter: options.limiter ?? sourceCardLimiter
  });
}

/**
 * Page cards for every teachable page that has none yet, then the glossary with the aliases the product site confirms.
 * `cachedCards` are the cards made while the sources were read; one is reused only when it was made from the same page
 * text.
 */
export async function understandStage(
  caller: StructuredCaller,
  prepared: PreparedCorpus,
  options: {
    concurrency?: number;
    onCard?: () => void;
    signal?: AbortSignal;
    cachedCards?: ReadonlyMap<string, PageCard>;
  } = {}
): Promise<Understanding> {
  const teachable = teachablePages(prepared.corpus);
  const cached = new Map<string, PageCard>();
  for (const page of teachable) {
    const card = options.cachedCards?.get(page.pageId);
    if (card?.contentHash === page.contentHash) cached.set(page.pageId, card);
  }
  const run = await pageCards(
    caller,
    teachable.filter((page) => !cached.has(page.pageId)),
    {
      concurrency: options.concurrency,
      onCard: options.onCard,
      signal: options.signal
    }
  );
  for (const page of teachable) {
    const card = cached.get(page.pageId);
    if (card) run.cards.set(page.pageId, card);
  }
  const documentationPageIds = new Set(
    prepared.corpus.pages.filter((page) => rungOf(page) === 1).map((page) => page.pageId)
  );
  const named = await addAliases(
    caller,
    buildGlossary(run.cards.values()),
    prepared.productPages.slice(0, ALIAS_PRODUCT_PAGES),
    { signal: options.signal, documentationPageIds }
  );

  return {
    cards: [...run.cards.values()],
    cardFailures: run.failures,
    glossary: named.glossary,
    aliasConflicts: named.conflicts
  };
}

/** Product pages whose text is sent to the glossary's alias pass: the first ones read are the most descriptive. */
const ALIAS_PRODUCT_PAGES = 25;

export interface PlanStageInput {
  prepared: PreparedCorpus;
  understanding: Understanding;
  answers: OnboardingAnswers;
  /** The most courses the person's scope allows; the material may support fewer. */
  courseCount: number;
  signal?: AbortSignal;
}

export interface PlannedBuild {
  courseList: CourseList;
  plans: CoursePlan[];
}

export interface PlanningPages {
  /** Pages a lesson may teach from. */
  pages: CorpusPage[];
  /** Product-site text the planner reads for context only: promotional pages and pages documentation supersedes. */
  reference: ProductPage[];
  material: 'documentation' | 'product-pages';
}

/** Whether a lesson may teach from the page: it has a card, and the card does not call it promotional. */
function isLessonSource(card: PageCard | undefined): card is PageCard {
  return !!card && !isPromotionalType(card.type);
}

/**
 * Chooses the pages the plan may teach from. Promotional pages never are, nor pages without a card, whose type is
 * unknown. Documentation teaches first; product pages and files join it only when documentation is too thin to carry a
 * course alone, and a product site's articles always can, as topic courses.
 */
export function planningPages(prepared: PreparedCorpus, cards: ReadonlyMap<string, PageCard>): PlanningPages {
  const teachable = teachablePages(prepared.corpus).filter((page) => isLessonSource(cards.get(page.pageId)));
  const documentationWords = teachable
    .filter((page) => rungOf(page) === 1)
    .reduce((total, page) => total + page.wordCount, 0);
  const documentationSufficient = documentationWords >= DOCUMENTATION_SUFFICIENT_WORDS;
  const pages: CorpusPage[] = [];
  const reference: ProductPage[] = [];

  for (const page of teachablePages(prepared.corpus)) {
    const card = cards.get(page.pageId);
    const supersededByDocs = rungOf(page) === 2 && documentationSufficient && card?.type !== 'article';
    const demoted = !isLessonSource(card) || supersededByDocs;
    if (demoted) {
      reference.push({ pageId: page.url, title: page.title, text: pageText(page) });
      continue;
    }

    pages.push(page);
  }

  return { pages, reference, material: documentationSufficient ? 'documentation' : 'product-pages' };
}

/** The course list, then one section plan per course. The number of courses follows from the material. */
export async function planStage(caller: StructuredCaller, input: PlanStageInput): Promise<PlannedBuild> {
  const cards = new Map(input.understanding.cards.map((card) => [card.pageId, card]));
  const chosen = planningPages(input.prepared, cards);
  if (!chosen.pages.length) {
    return { courseList: { courses: [], coverage: { used: [], excluded: [], unplaced: [] }, issues: [] }, plans: [] };
  }

  const productPages = [
    ...input.prepared.productPages,
    ...chosen.reference.filter((page) => !input.prepared.productPages.some((product) => product.pageId === page.pageId))
  ];
  const capacity = courseCapacity(chosen.pages, input.courseCount, cards);
  const planInput = {
    pages: chosen.pages,
    cards,
    productPages,
    answers: input.answers,
    courseCount: capacity.max,
    productCourseMax: capacity.productMax,
    material: chosen.material,
    locale: input.prepared.corpus.locale,
    signal: input.signal
  };
  const courseList = await planCourseList(caller, planInput);
  const plans = await planCourses(caller, planInput, courseList, input.understanding.glossary);

  return { courseList, plans };
}

const COURSE_COST_PER_SECTION_USD = 0.015;
const COURSE_COST_PER_10K_SOURCE_CHARS_USD = 0.0056;
const COURSE_COST_MARGIN = 1.8;

/**
 * What writing, checking and repairing one planned course should cost at most: $0.015 a section plus $0.0056 for every
 * 10,000 characters of source the writer is sent, one request a lesson (`writerSourceChars`), fitted to 20 measured
 * courses (each within 0.69–1.61× of it, 30 Nov), times a 1.8 margin. The source size, not the lesson count, drives
 * the cost: five lessons over long pages cost more than twenty over short ones.
 */
export function courseCostEstimateUsd(plan: CoursePlan, corpus: Corpus): number {
  const briefs = courseBriefs(plan, corpus, []);
  const sourceChars = briefs.reduce((total, brief) => total + writerSourceChars(brief), 0);
  const estimateUsd =
    briefs.length * COURSE_COST_PER_SECTION_USD + (sourceChars / 10_000) * COURSE_COST_PER_10K_SOURCE_CHARS_USD;

  return estimateUsd * COURSE_COST_MARGIN;
}

/**
 * The planned courses the budget left after planning can write and finish, at `costOf` each, taken in plan order; a
 * course that does not fit is set aside before anything is spent on it, so no course stops half way for lack of
 * budget. The first course is always kept.
 */
export function affordablePlans(
  plans: CoursePlan[],
  remainingUsd: number,
  costOf: (plan: CoursePlan) => number
): { kept: CoursePlan[]; dropped: CoursePlan[] } {
  const kept: CoursePlan[] = [];
  const dropped: CoursePlan[] = [];
  let left = remainingUsd;

  for (const plan of plans) {
    const costUsd = costOf(plan);
    if (kept.length && costUsd > left) {
      dropped.push(plan);
      continue;
    }

    kept.push(plan);
    left -= costUsd;
  }

  return { kept, dropped };
}

/** The section briefs of one planned course. Pure, so each stage can rebuild them instead of storing them. */
export function courseBriefs(plan: CoursePlan, corpus: Corpus, glossary: GlossaryEntry[]): SectionBrief[] {
  const pagesById = new Map(corpus.pages.map((page) => [page.pageId, page]));

  return sectionBriefs(plan, pagesById, glossary);
}

export interface CourseStageInput {
  plan: CoursePlan;
  corpus: Corpus;
  glossary: GlossaryEntry[];
  /** When the pages were read, for every citation. */
  fetchedAt: string;
  signal?: AbortSignal;
}

export interface WriteStageInput extends CourseStageInput {
  /** Where the reader stored each image, by its source URL. An image without a stored copy is left out. */
  storedImages?: Readonly<Record<string, string>>;
  /** For each embedded video's oEmbed answer; without it, embedded videos are left out. */
  fetcher?: Fetcher;
  channelVideos?: ChannelVideo[];
  /** The host's lesson block types the writer may use besides Markdown; none when absent. */
  blockCatalogue?: CatalogueBlock[];
  onSectionDone?: () => void;
  /** Holds what one section's visuals request may cost (`WriteCourseInput.holdVisuals`). */
  holdVisuals?: WriteCourseInput['holdVisuals'];
}

/** Writes one planned course: sections with citations, checks, final quiz, practice tasks and media. */
export async function writeStage(caller: BuildCaller, input: WriteStageInput): Promise<WrittenCourse> {
  const fetcher = input.fetcher;
  const signalledFetcher: Fetcher | undefined = fetcher && {
    get: (url, options) => fetcher.get(url, withSignal(options, input.signal))
  };
  const storedImages = input.storedImages;

  return writeCourse(caller, {
    plan: input.plan,
    briefs: courseBriefs(input.plan, input.corpus, input.glossary),
    glossary: courseGlossary(input.glossary, new Set(input.plan.course.pageIds)),
    fetchedAt: input.fetchedAt,
    storedImageUrl: (url) => storedImages?.[url] ?? null,
    videoInfo: signalledFetcher ? (url, signal) => oembedInfo(signalledFetcher, url, signal) : undefined,
    channelVideos: input.channelVideos,
    blockCatalogue: input.blockCatalogue,
    locale: input.corpus.locale,
    holdVisuals: input.holdVisuals,
    onSectionDone: input.onSectionDone,
    signal: input.signal
  });
}

/** The stored copy of every image the reader captured, by the image's source URL. */
export function storedImages(sources: ReadSourceStage[]): Record<string, string> {
  const stored: Record<string, string> = {};
  for (const entry of sources)
    for (const media of Object.values(entry.media))
      for (const image of media.images) if (image.storedUrl) stored[image.url] = image.storedUrl;

  return stored;
}

function countByKind(issues: CheckIssue[]): Record<string, number> {
  return issues.reduce<Record<string, number>>(
    (acc, issue) => ({ ...acc, [issue.kind]: (acc[issue.kind] ?? 0) + 1 }),
    {}
  );
}

export interface FinishStageInput extends CourseStageInput {
  written: WrittenCourse;
  /** Titles of the build's other courses; a lesson never refers to another course. */
  otherCourseTitles: string[];
  /** The host's block catalogue the course was written with; without it every catalogued block is checked as claims. */
  blockCatalogue?: CatalogueBlock[];
  concurrency?: number;
}

export interface FinishedCourse {
  course: PackageCourse;
  /** Whether the course is a valid package course with every lesson and question checked; only these are exported. */
  valid: boolean;
  /** `unchecked` counts the lessons and questions whose check failed every attempt, so neither passed nor repaired. */
  check: { claims: number; issuesByKind: Record<string, number>; unchecked: number };
  repair: Omit<RepairedCourse, 'course'>;
  /** Lessons with a spec whose conformance check failed, kept as written; a course with any is not valid. */
  conformanceUnchecked: UncheckedLesson[];
  /** Sections with fewer than 2 lessons merged into a neighbour, in code. */
  merges: SectionMerge[];
  /**
   * The in-lesson questions, term decks, matching game (`pages`) and course map, recap and quick reference
   * placed in lessons; absent when no reinforcement was written and no page was placed.
   */
  reinforcement?: PlacedReinforcement;
  /** The pages of the lesson visuals placed in lessons, by kind; absent when the write stage wrote no visuals. */
  visuals?: PlacedVisuals;
  /** For the build report: what writing and repair left out, and the gaps writing found. */
  removedItems: BuildReport['removedItems'];
  gaps: BuildReport['gaps'];
}

/**
 * Checks a written course, repairs what failed, then merges sections left with fewer than 2 lessons; the in-lesson
 * questions and term decks are checked at the same time, the two sharing one limit of `concurrency` checks or repairs
 * at once. Catalogued blocks checked as a question or by their figures are checked first and taken out when they fail.
 * A course with lessons or questions left unchecked is not valid; a spent budget or an unusable model rejects the
 * stage, once the part still running has stopped. A reinforcement block or page whose building throws is left out and
 * listed, never failing the course. The lesson visuals the write stage checked are checked again against the repaired
 * and merged lessons and placed (`placeReinforcement`); the visuals it dropped, and the sections it asked for none, are
 * listed.
 */
export async function finishStage(caller: BuildCaller, input: FinishStageInput): Promise<FinishedCourse> {
  const briefs = courseBriefs(input.plan, input.corpus, input.glossary);
  const videoUrls = input.written.course.sections.flatMap((section) =>
    section.lessons.flatMap((lesson) => lesson.blocks.flatMap((block) => (block.type === 'video' ? [block.url] : [])))
  );
  const blocks = corpusBlockLookup(input.corpus.pages);
  const allowedUrls = new Set([...input.corpus.pages.map((page) => page.url), ...videoUrls]);
  const glossaryNames = new Set(
    input.glossary.flatMap((entry) => [entry.name, ...entry.aliases.map((alias) => alias.name)])
  );
  const checks: CheckContext = {
    blocks,
    allowedUrls,
    glossary: glossaryNames,
    otherCourseTitles: input.otherCourseTitles,
    lessonSources: lessonSources(briefs),
    blockCatalogue: input.blockCatalogue
  };
  const context = {
    courseTitle: input.plan.title,
    audience: input.plan.course.audience,
    outcomes: input.plan.outcomes,
    glossary: courseGlossary(input.glossary, new Set(input.plan.course.pageIds)),
    fetchedAt: input.fetchedAt
  };

  const { course: writtenCourse, removed: removedBlocks } = withCheckedCatalogueBlocks(input.written.course, checks);
  const citationsOf = briefCitations(briefs, input.fetchedAt);
  const controller = new AbortController();
  const stop = () => controller.abort(input.signal?.reason);
  if (input.signal?.aborted) stop();
  else input.signal?.addEventListener('abort', stop, { once: true });
  const signal = controller.signal;
  const limiter = new ConcurrencyLimiter(input.concurrency ?? DEFAULT_CHECK_CONCURRENCY);
  const checkAndRepair = async () => {
    const checked = await checkCourse(caller, writtenCourse, checks, {
      concurrency: input.concurrency,
      limiter,
      signal
    });
    const repaired = await repairCourse(caller, {
      course: writtenCourse,
      briefs,
      context,
      checks,
      issues: checked.issues,
      claims: checked.claims,
      concurrency: input.concurrency,
      limiter,
      signal
    });

    return { checked, repaired };
  };
  const failures: unknown[] = [];
  const stopOthers = (error: unknown): never => {
    failures.push(error);
    controller.abort(error);
    throw error;
  };
  const [checkedAndRepaired, reinforcementChecked] = await Promise.allSettled([
    checkAndRepair().catch(stopOthers),
    input.written.reinforcement
      ? checkReinforcement(caller, input.written.reinforcement, blocks, citationsOf, {
          concurrency: input.concurrency,
          limiter,
          signal,
          game: (input.blockCatalogue ?? []).some((entry) => entry.by === 'page' && !!entry.pages.practice)
        }).catch(stopOthers)
      : null
  ]).finally(() => input.signal?.removeEventListener('abort', stop));
  if (checkedAndRepaired.status === 'rejected' || reinforcementChecked.status === 'rejected') throw failures[0];

  const { checked, repaired } = checkedAndRepaired.value;
  const checkedReinforcement = reinforcementChecked.value;
  const issuesByKind = countByKind(checked.issues);
  const { course: merged, merges } = mergeSmallSections(repaired.course);
  const { course: _repairedCourse, ...repair } = repaired;
  const reinforced = placeReinforcement(
    merged,
    { ...(checkedReinforcement ?? { questions: [], decks: [] }), visuals: input.written.visuals?.visuals },
    input.blockCatalogue ?? [],
    citationsOf,
    {
      outcomes: input.plan.outcomes,
      sections: input.plan.sections.map((section) => ({
        objectives: section.objectives.map((objective) => objective.text),
        lessons: section.lessons.map((lesson) => ({ key: lesson.key, objectives: lesson.objectives ?? [] }))
      })),
      blocks: new Map(
        briefs.flatMap((brief) =>
          brief.lessons.flatMap((lesson) =>
            lesson.sources.flatMap((source) => source.blocks.map((block) => [block.id, block] as const))
          )
        )
      )
    },
    { locale: input.corpus.locale, written: writtenCourse }
  );
  const course = reinforced.course;
  const placedAny = Object.values(reinforced.placed).some((count) => count > 0);
  const conformanceUnchecked = input.written.conformance?.unchecked ?? [];
  const removedItems: BuildReport['removedItems'] = [
    ...removedBlocks.map((entry) => ({
      kind: (entry.target.startsWith('question:') ? 'question' : 'lesson') as 'question' | 'lesson',
      ...entry
    })),
    ...(checkedReinforcement?.removed ?? []),
    ...reinforced.removed,
    ...(input.written.visuals?.dropped ?? []).map((entry) => ({
      kind: entry.lessonKey ? ('lesson' as const) : ('section' as const),
      target: entry.lessonKey ? lessonTarget(entry.lessonKey) : `section:${entry.sectionKey}`,
      reason: `${entry.kind} visual dropped: ${entry.problems.join('; ')}`
    })),
    ...(input.written.visuals?.skippedSections ?? []).map((entry) => ({
      kind: 'section' as const,
      target: `section:${entry.sectionKey}`,
      reason: `visuals not written: ${entry.reason}`
    })),
    ...repaired.removed.map((entry) => ({
      kind: entry.what === 'blocks' ? ('lesson' as const) : entry.what,
      target: entry.target,
      reason: entry.what === 'blocks' ? `paragraphs removed: ${entry.reason}` : entry.reason
    })),
    ...conformanceUnchecked.map((entry) => ({
      kind: 'lesson' as const,
      target: lessonTarget(entry.lessonKey),
      reason: `kept as written: ${entry.reason}`
    }))
  ];
  const claims = [...checked.claims.values()].reduce((total, results) => total + results.length, 0);

  return {
    course,
    valid:
      checked.unchecked.length === 0 && conformanceUnchecked.length === 0 && ZPackageCourse.safeParse(course).success,
    check: { claims, issuesByKind, unchecked: checked.unchecked.length },
    repair,
    conformanceUnchecked,
    merges,
    ...((checkedReinforcement || placedAny) && { reinforcement: reinforced.placed }),
    ...(input.written.visuals && { visuals: reinforced.visuals }),
    removedItems,
    gaps: input.written.gaps
  };
}

/** The citations of source blocks by id, read from the briefs' sources; blocks of one page share a citation. */
export function briefCitations(briefs: SectionBrief[], fetchedAt: string): (blockIds: string[]) => Citation[] {
  const sourceOf = new Map(
    briefs.flatMap((brief) =>
      brief.lessons.flatMap((lesson) =>
        lesson.sources.flatMap((source) => source.blocks.map((block) => [block.id, source] as const))
      )
    )
  );

  return (blockIds) => {
    const byPage = new Map<string, Citation>();
    for (const blockId of blockIds) {
      const source = sourceOf.get(blockId);
      if (!source) continue;

      const citation = byPage.get(source.url) ?? {
        pageUrl: source.url,
        blockIds: [],
        contentHash: source.contentHash,
        fetchedAt
      };
      if (!citation.blockIds.includes(blockId)) citation.blockIds.push(blockId);
      byPage.set(source.url, citation);
    }

    return [...byPage.values()];
  };
}

export interface BuildReportInput {
  sourceMap: Pick<SourceMap, 'needsConfirmation' | 'skipped'>;
  sources: ReadSourceStage[];
  prepared: PreparedCorpus;
  finished: FinishedCourse[];
  cost: BuildReport['cost'];
  timings: BuildReport['timings'];
}

/** The build report: what was read, held, skipped and excluded, and what checking and repair changed. */
export function buildReport(input: BuildReportInput): BuildReport {
  return {
    sources: input.sources.map((entry) => ({
      url: entry.source.url,
      kind: entry.source.kind,
      evidence: entry.source.evidence,
      access: entry.source.access,
      status: entry.outcome,
      completeness: {
        declared: entry.completeness.declared,
        read: entry.completeness.read,
        ratio: entry.completeness.ratio,
        status: entry.completeness.status
      }
    })),
    held: input.sourceMap.needsConfirmation.map((source) => ({ url: source.url, reason: 'needs-confirmation' })),
    skipped: input.sourceMap.skipped.map((candidate) => ({ url: candidate.url, reason: candidate.reason })),
    excludedPages: input.prepared.corpus.pages.flatMap((page) =>
      page.excluded ? [{ url: page.url, title: page.title, reason: page.excluded }] : []
    ),
    contradictions: [],
    gaps: input.finished.flatMap((entry) => entry.gaps),
    removedItems: input.finished.flatMap((entry) => entry.removedItems),
    gate: input.prepared.gate,
    cost: input.cost,
    timings: input.timings
  };
}

/** A learning package holding one finished course, so a host can create each course as soon as it is ready. */
export function coursePackage(
  course: PackageCourse,
  report: BuildReport,
  locale: string,
  labels: PackageLabels
): LearningPackage {
  return { version: LEARNING_PACKAGE_VERSION, locale, labels, courses: [course], report };
}
