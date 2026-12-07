/**
 * Runs the build stages (`src/pipeline/stages.ts`) on one live site, step by step, the way the jobs worker chains them,
 * saving each step's result under eval-data/<site>/build/ so no step runs past 7 minutes and a failed step is rerun
 * alone:
 *   discover   finds the product site and the documentation sources; no requests to Claude
 *   read       reads every accepted source (the product site up to --product-pages); no requests to Claude
 *   prepare    corpus and usefulness gate, and a cost estimate for the paid steps; no requests to Claude
 *   understand page cards and glossary (paid)
 *   plan       course list and section plans (paid)
 *   write      writes one planned course, --course=<n> (1-based, default 1) (paid); --blocks gives the writer the
 *              lesson block catalogue the jobs worker gives it (`courseBuilderBlockCatalogue` in packages/core), which
 *              needs the script run with tsx and @cio/utils built
 *   finish     checks and repairs that course, and merges small sections (paid); pass --blocks as for write, so
 *              question and figures blocks are checked as the jobs worker checks them
 *   judge      groundedness of the finished course by an independent judge (Opus), each lesson against the sources
 *              its section was written from, as in check-gold.mjs (paid); --judge-lessons=<n> judges n lessons spread
 *              evenly over the course instead of all of them; --judge-only=<lesson keys> judges those lessons again and
 *              keeps the saved verdicts of the others whose lesson and sources are unchanged (a changed one is
 *              reported as failed until judged again)
 *   package    the learning package of every finished course that passed its checks, for an import; fails when the
 *              package does not match its schema; no requests to Claude
 * `--sections=<keys>` writes, finishes and judges only those sections of the planned course.
 * Paid steps need ANTHROPIC_API_KEY and stop sending requests once --budget (default 15) dollars are spent across steps.
 * `--variant=<name>` writes to eval-data/<site>/build-<name>/ and reads what it lacks from build-<base> (`--base=<name>`),
 * then build/, so candidates can share one plan without overwriting each other.
 * Responses are cached in eval-data/http-cache (shared with read-sites.mjs); --fresh fetches everything again.
 * Progress every 30 s. A step stops after `--step-limit=<seconds>` (default 400); the plan of a large four-course site
 * needs more.
 * The read step reads as the jobs worker does: rendering (`--no-render` to skip), PDFs, and 100 product-site pages when
 * the site has no open documentation.
 * Run: npx tsx eval/build-site.mjs --site=<domain> --step=<step> [--course=1] [--max-pages=300] [--product-pages=25]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

import {
  buildReport,
  RoutedClient,
  courseBriefs,
  coursePackage,
  createFetcher,
  discoverSources,
  finishStage,
  groundednessScore,
  judgeLessonGroundedness,
  sectionSources,
  mapLimit,
  planStage,
  prepareCorpus,
  readStage,
  teachablePages,
  understandStage,
  writeStage,
  ENGLISH_PACKAGE_LABELS,
  ZLearningPackage
} from '../dist/index.js';

import { withDiskCache } from './http-cache.mjs';
import { fingerprintOf, retainedJudgments } from './judgments.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const site = option('site', null);
const step = option('step', null);
if (!site || !step) throw new Error('--site and --step are required');

const siteDir = (name) => join(ROOT, 'eval-data', site, name);
const variant = option('variant', null);
const base = option('base', null);
const OUT = siteDir(variant ? `build-${variant}` : 'build');
const READ_DIRS = [OUT, ...(base ? [siteDir(`build-${base}`)] : []), siteDir('build')];
mkdirSync(OUT, { recursive: true });
const LOCALE = 'en';
const STEP_LIMIT_MS = Number(option('step-limit', 400)) * 1000;
const maxPages = Number(option('max-pages', 300));
const productPages = Number(option('product-pages', 25));
const PRODUCT_PAGES_WITHOUT_DOCS = 100;
const courseCount = Number(option('courses', 4));
const JUDGE_MODEL = { model: 'claude-opus-5-5', effort: 'medium' };
const JUDGE_CONCURRENCY = Number(option('judge-concurrency', 8));
const budgetUsd = Number(option('budget', 15));
const courseNumber = Number(option('course', 1));
const judgeLessons = Number(option('judge-lessons', 0));
const ANSWERS = {
  firstOutcome: 'onboard-customers',
  jobRole: 'customer-education',
  companySize: '51-200',
  learningMethod: 'help-docs'
};

const pathOf = (name) => READ_DIRS.map((dir) => join(dir, name)).find((path) => existsSync(path));
const has = (name) => !!pathOf(name);
const readJson = (name) => {
  const raw = readFileSync(pathOf(name));

  return JSON.parse(name.endsWith('.gz') ? gunzipSync(raw).toString('utf8') : raw.toString('utf8'));
};
const writeJson = (name, value) =>
  writeFileSync(
    join(OUT, name),
    name.endsWith('.gz') ? gzipSync(JSON.stringify(value)) : `${JSON.stringify(value, null, 2)}\n`
  );
const ledger = () => (has('cost.json') ? readJson('cost.json') : { byStep: {}, byRole: {}, seconds: {} });
const spentSoFar = () => {
  const costs = ledger();

  return Object.values(costs.spentByStep ?? costs.byStep).reduce((sum, cost) => sum + cost, 0);
};

const startedAt = Date.now();
const seconds = () => Math.round((Date.now() - startedAt) / 1000);
const deadline = new AbortController();
setTimeout(() => deadline.abort(new Error('step stopped at its time limit')), STEP_LIMIT_MS).unref();
let progress = () => '';
const timer = setInterval(() => console.log(`[progress ${seconds()}s] ${step}: ${progress()}`), 30_000);

const fetcher = withDiskCache(createFetcher({ productToken: 'ClassroomIO-CourseBuilder-Eval' }), {
  fresh: argv.includes('--fresh')
});
let client = null;
const claude = () => {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  client ??= new RoutedClient({
    apiKey: process.env.ANTHROPIC_API_KEY,
    budget: { limitUsd: budgetUsd, spentUsd: spentSoFar() }
  });
  progress = () => `${client.ledger.entries.length} requests, $${client.ledger.totalCostUsd.toFixed(3)} this step`;

  return client;
};

function recordCost(name) {
  const costs = ledger();
  if (client) {
    costs.tokens ??= {};
    const ofThisStep = (key) => key.startsWith(`${name}:`);
    for (const key of Object.keys(costs.byRole).filter(ofThisStep)) delete costs.byRole[key];
    for (const key of Object.keys(costs.tokens).filter(ofThisStep)) delete costs.tokens[key];
    costs.spentByStep ??= { ...costs.byStep };
    costs.byStep[name] = Number(client.ledger.totalCostUsd.toFixed(4));
    costs.spentByStep[name] = Number(((costs.spentByStep[name] ?? 0) + client.ledger.totalCostUsd).toFixed(4));
    for (const [role, row] of Object.entries(client.ledger.byRole()))
      costs.byRole[`${name}:${role}`] = Number(row.costUsd.toFixed(4));
    for (const entry of client.ledger.entries) {
      const key = `${name}:${entry.role}`;
      const row = (costs.tokens[key] ??= {
        calls: 0,
        input: 0,
        cacheWrite: 0,
        cacheRead: 0,
        output: 0,
        slowestSeconds: 0,
        models: []
      });
      if (!row.models.includes(entry.model)) row.models.push(entry.model);
      row.calls += 1;
      row.input += entry.inputTokens;
      row.cacheWrite += entry.cacheWrite5mTokens + entry.cacheWrite1hTokens;
      row.cacheRead += entry.cacheReadTokens;
      row.output += entry.outputTokens;
      row.slowestSeconds = Math.max(row.slowestSeconds, Math.round(entry.durationMs / 1000));
    }
  }
  costs.seconds[name] = seconds();
  writeJson('cost.json', costs);
  if (client) {
    const timeline = client.ledger.entries
      .map((entry) => ({
        role: entry.role,
        startS: Number(((entry.endedAt - entry.durationMs - startedAt) / 1000).toFixed(1)),
        seconds: Number((entry.durationMs / 1000).toFixed(1)),
        input: entry.inputTokens + entry.cacheWrite5mTokens + entry.cacheWrite1hTokens + entry.cacheReadTokens,
        cacheRead: entry.cacheReadTokens,
        output: entry.outputTokens,
        costUsd: Number(entry.costUsd.toFixed(4))
      }))
      .sort((left, right) => left.startS - right.startS);
    writeJson(`timeline-${name}.json`, timeline);
  }
}

const loadSources = () => readJson('sources.json');
const loadRead = () => readJson('read.json.gz');
const loadPrepared = () => readJson('prepared.json.gz');
const fetchedAtOf = (reads) => reads.map((entry) => entry.readAt).sort()[0];

async function discover() {
  const map = await discoverSources(`https://${site}/`, { fetcher });
  writeJson('sources.json', map);
  console.log({
    sources: map.sources.map((source) => `${source.kind} ${source.url} (${source.evidence}, ${source.access})`),
    needsConfirmation: map.needsConfirmation.map((source) => source.url),
    skipped: map.skipped.length,
    youtube: map.youtubeChannels
  });
}

/**
 * The product site's page budget as the jobs worker sets it: `--product-pages` when an open documentation source sits
 * beside it, at least `PRODUCT_PAGES_WITHOUT_DOCS` when none does.
 */
function productPageBudget(map) {
  const hasDocumentation = map.sources.some((entry) => entry.kind !== 'product-site' && entry.access === 'open');

  return hasDocumentation ? productPages : Math.max(productPages, PRODUCT_PAGES_WITHOUT_DOCS);
}

/** PDF text through `pdf-parse`, resolved from packages/core where the worker gets it. */
async function pdfExtractor() {
  const pdfParse = createRequire(join(ROOT, '..', 'core', 'package.json'))('pdf-parse');

  return async (bytes) => (await pdfParse(bytes)).text;
}

/**
 * The worker's headless renderer, unless `--no-render`. Needs the script run with tsx, since the renderer is TypeScript
 * in apps/jobs; without tsx, or without a local Chromium, pages are read without rendering, as a worker without a
 * browser would.
 */
async function pageRenderer() {
  if (argv.includes('--no-render')) return null;

  try {
    const module = await import('../../../apps/jobs/src/services/course-builder/renderer.ts');
    const renderer = module.createRenderer({
      userAgent: 'ClassroomIO-CourseBuilder-Eval/0.1 (+https://classroomio.com)'
    });

    return (await renderer.available()) ? renderer : null;
  } catch (error) {
    console.log(`renderer unavailable: ${error instanceof Error ? error.message : error}`);

    return null;
  }
}

async function read() {
  const map = loadSources();
  const renderer = await pageRenderer();
  const extractPdf = await pdfExtractor();
  const productSiteBudget = productPageBudget(map);
  console.log({ renderer: Boolean(renderer), productSiteBudget });
  const counts = Object.fromEntries(map.sources.map((source) => [source.url, 0]));
  progress = () =>
    Object.entries(counts)
      .map(([url, count]) => `${url} ${count}`)
      .join(', ');
  const reads = await Promise.all(
    map.sources.map((source) =>
      readStage({
        source,
        sourceMap: map,
        fetcher,
        renderer,
        locale: LOCALE,
        maxPages: source.kind === 'product-site' ? productSiteBudget : maxPages,
        deadlineAt: startedAt + STEP_LIMIT_MS - 30_000,
        siblingRoots: map.sources.filter((entry) => entry.url !== source.url).map((entry) => entry.url),
        extractPdf,
        onPage: () => (counts[source.url] += 1),
        signal: deadline.signal
      })
    )
  );
  await renderer?.close();
  writeJson('read.json.gz', reads);
  console.log(
    reads.map((entry) => ({
      url: entry.source.url,
      kind: entry.source.kind,
      outcome: entry.outcome,
      pages: entry.pages.length,
      completeness: entry.completeness
    }))
  );
}

function prepare() {
  const reads = loadRead();
  const prepared = prepareCorpus(reads, LOCALE);
  writeJson('prepared.json.gz', prepared);
  const teachable = teachablePages(prepared.corpus);
  const words = teachable.reduce((sum, page) => sum + page.wordCount, 0);
  console.log({
    pages: prepared.corpus.pages.length,
    teachable: teachable.length,
    words,
    excluded: prepared.corpus.excluded,
    productPages: prepared.productPages.length,
    gate: prepared.gate,
    estimateUsd: {
      understand: Number(((teachable.length / 286) * 0.21).toFixed(2)),
      plan: 0.23,
      note: 'cards and plan as measured in prd/course-builder/README.md §8; each course then costs up to courseCostEstimateUsd of its plan'
    }
  });
}

async function understand() {
  const prepared = loadPrepared();
  if (!prepared.gate.passed) throw new Error(`The gate stopped this site: ${prepared.gate.reason}`);

  let cards = 0;
  const caller = claude();
  const base = progress;
  progress = () => `${cards} cards; ${base()}`;
  const understanding = await understandStage(caller, prepared, {
    onCard: () => (cards += 1),
    signal: deadline.signal
  });
  writeJson('understanding.json.gz', understanding);
  console.log({
    cards: understanding.cards.length,
    failures: understanding.cardFailures.length,
    glossary: understanding.glossary.length,
    aliases: understanding.glossary.reduce((sum, entry) => sum + entry.aliases.length, 0),
    aliasConflicts: understanding.aliasConflicts.length,
    costUsd: client.ledger.totalCostUsd
  });
}

async function plan() {
  const planned = await planStage(claude(), {
    prepared: loadPrepared(),
    understanding: readJson('understanding.json.gz'),
    answers: ANSWERS,
    courseCount,
    signal: deadline.signal
  });
  writeJson('plan.json', planned);
  console.log({
    courses: planned.plans.map(
      (entry) =>
        `${entry.title}: ${entry.sections.length} sections, ${entry.sections.reduce((sum, section) => sum + section.lessons.length, 0)} lessons${entry.issues.length ? `, issues ${JSON.stringify(entry.issues)}` : ''}`
    ),
    coverage: {
      used: planned.courseList.coverage.used.length,
      excluded: planned.courseList.coverage.excluded.length,
      unplaced: planned.courseList.coverage.unplaced.length
    },
    listIssues: planned.courseList.issues,
    costUsd: client.ledger.totalCostUsd
  });
}

function plannedCourse() {
  const { plans } = readJson('plan.json');
  const planned = plans[courseNumber - 1];
  if (!planned) throw new Error(`The plan has ${plans.length} courses; --course=${courseNumber} is not one`);

  const only = option('sections', null)?.split(',');
  const chosen = only
    ? { ...planned, sections: planned.sections.filter((section) => only.includes(section.key)) }
    : planned;

  return { plans: plans.map((entry) => (entry === planned ? chosen : entry)), chosen };
}

/** The lesson block catalogue with `--blocks`, as the jobs worker builds it; none without, so the writer writes Markdown. */
async function blockCatalogue() {
  if (!argv.includes('--blocks')) return [];

  const module = await import('../../core/src/services/course-builder/export.ts');

  return module.courseBuilderBlockCatalogue();
}

async function write() {
  const { chosen } = plannedCourse();
  const prepared = loadPrepared();
  const { glossary } = readJson('understanding.json.gz');
  const catalogue = await blockCatalogue();
  console.log({ blockTypes: catalogue.map((entry) => entry.type) });
  const written = await writeStage(claude(), {
    plan: chosen,
    corpus: prepared.corpus,
    glossary,
    fetchedAt: fetchedAtOf(loadRead()),
    fetcher,
    blockCatalogue: catalogue,
    signal: deadline.signal
  });
  writeJson(`written-${courseNumber}.json`, written);
  console.log({
    course: written.course.title,
    sections: written.course.sections.length,
    lessons: written.course.sections.reduce((sum, section) => sum + section.lessons.length, 0),
    blocks: written.course.sections
      .flatMap((section) => section.lessons.flatMap((lesson) => lesson.blocks))
      .filter((block) => block.type === 'block')
      .map((block) => block.blockType),
    stats: written.stats,
    issues: written.issues,
    gaps: written.gaps.length,
    costUsd: client.ledger.totalCostUsd
  });
}

async function finish() {
  const { plans, chosen } = plannedCourse();
  const prepared = loadPrepared();
  const { glossary } = readJson('understanding.json.gz');
  const finished = await finishStage(claude(), {
    plan: chosen,
    corpus: prepared.corpus,
    glossary,
    fetchedAt: fetchedAtOf(loadRead()),
    written: readJson(`written-${courseNumber}.json`),
    otherCourseTitles: plans.filter((entry) => entry !== chosen).map((entry) => entry.title),
    blockCatalogue: await blockCatalogue(),
    signal: deadline.signal
  });
  writeJson(`finished-${courseNumber}.json`, finished);
  console.log({
    valid: finished.valid,
    check: finished.check,
    repaired: finished.repair.repaired.length,
    removed: finished.removedItems,
    merges: finished.merges.length,
    costUsd: client.ledger.totalCostUsd
  });
}

/** `count` items spread evenly over `items`, first and last included; all of them when `count` is 0 or covers them. */
function evenSample(items, count) {
  if (!count || count >= items.length) return items;
  if (count === 1) return [items[0]];

  const step = (items.length - 1) / (count - 1);

  return Array.from({ length: count }, (_, index) => items[Math.round(index * step)]);
}

async function judge() {
  const { chosen } = plannedCourse();
  const prepared = loadPrepared();
  const { glossary } = readJson('understanding.json.gz');
  const finished = readJson(`finished-${courseNumber}.json`);
  const sources = sectionSources(courseBriefs(chosen, prepared.corpus, glossary));
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  client = new RoutedClient({
    apiKey: process.env.ANTHROPIC_API_KEY,
    roleModels: { checker: JUDGE_MODEL },
    budget: { limitUsd: budgetUsd, spentUsd: spentSoFar() }
  });
  progress = () => `${client.ledger.entries.length} requests, $${client.ledger.totalCostUsd.toFixed(3)} this step`;

  const only = option('judge-only', null)?.split(',');
  const allLessons = finished.course.sections.flatMap((section) => section.lessons);
  const sourcePagesOf = (lesson) =>
    (sources.get(lesson.key) ?? []).map((source) => ({ url: source.url, title: source.title, blocks: source.blocks }));
  const fingerprints = Object.fromEntries(
    allLessons.map((lesson) => [lesson.key, fingerprintOf({ lesson, sources: sourcePagesOf(lesson) })])
  );
  const earlier = only ? readJson(`judged-${courseNumber}.json`) : null;
  const retained = only ? retainedJudgments(earlier, new Set(only), fingerprints) : { byLesson: {}, failed: [] };
  const byLesson = retained.byLesson;
  const failed = retained.failed;
  const lessons = only
    ? allLessons.filter((lesson) => only.includes(lesson.key))
    : evenSample(allLessons, judgeLessons);
  await mapLimit(lessons, JUDGE_CONCURRENCY, async (lesson) => {
    try {
      const judged = await judgeLessonGroundedness(client, lesson, sourcePagesOf(lesson), deadline.signal);
      byLesson[lesson.key] = judged.map((entry) => ({
        text: entry.claim.text,
        blockIds: entry.claim.blockIds,
        verdict: entry.verdict,
        reason: entry.reason
      }));
    } catch (error) {
      failed.push({ lesson: lesson.key, reason: error.message });
    }
  });

  const claims = Object.values(byLesson).flat();
  const verdicts = {};
  for (const claim of claims) verdicts[claim.verdict] = (verdicts[claim.verdict] ?? 0) + 1;
  const result = {
    course: finished.course.title,
    score: groundednessScore(claims),
    lessons: Object.keys(byLesson).length,
    claims: claims.length,
    verdicts,
    failed,
    costUsd: Number(((earlier?.costUsd ?? 0) + client.ledger.totalCostUsd).toFixed(4)),
    fingerprints: Object.fromEntries(Object.keys(byLesson).map((key) => [key, fingerprints[key]])),
    byLesson
  };
  writeJson(`judged-${courseNumber}.json`, result);
  console.log({ ...result, byLesson: undefined, fingerprints: undefined });
}

function learningPackage() {
  const reads = loadRead();
  const finishedFiles = readJson('plan.json').plans.flatMap((_, index) =>
    has(`finished-${index + 1}.json`) ? [{ number: index + 1, ...readJson(`finished-${index + 1}.json`) }] : []
  );
  const invalid = finishedFiles.filter((entry) => !entry.valid).map((entry) => entry.number);
  if (invalid.length) console.log(`left out of the package, failed their checks: course ${invalid.join(', ')}`);
  const finished = finishedFiles.filter((entry) => entry.valid);
  if (!finished.length) throw new Error('No valid course is finished yet');

  const costs = ledger();
  const report = buildReport({
    sourceMap: loadSources(),
    sources: reads,
    prepared: loadPrepared(),
    finished,
    cost: { totalUsd: Number(spentSoFar().toFixed(4)), byRole: costs.byRole },
    timings: {
      totalSeconds: Object.values(costs.seconds).reduce((sum, value) => sum + value, 0),
      byStage: costs.seconds
    }
  });
  const pkg = { ...coursePackage(finished[0].course, report, LOCALE, ENGLISH_PACKAGE_LABELS) };
  pkg.courses = finished.map((entry) => entry.course);
  const valid = ZLearningPackage.safeParse(pkg);
  if (!valid.success) {
    throw new Error(`The learning package fails its schema: ${JSON.stringify(valid.error.issues.slice(0, 5))}`);
  }

  writeJson('learning-package.json', pkg);
  console.log({ courses: pkg.courses.length, valid: valid.success });
}

const steps = { discover, read, prepare, understand, plan, write, finish, judge, package: learningPackage };
if (!steps[step]) throw new Error(`Unknown step "${step}"`);
const costName = ['write', 'finish', 'judge'].includes(step) ? `${step}-${courseNumber}` : step;
try {
  await steps[step]();
} finally {
  clearInterval(timer);
  recordCost(costName);
}
console.log(`${step} done in ${seconds()}s; $${spentSoFar().toFixed(3)} spent across steps`);
process.exit(0);
