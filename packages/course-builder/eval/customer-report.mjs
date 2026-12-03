/**
 * Per-site report for the held-out customer split (`split.customer` in sites-icp.json), read from what
 * `build-site.mjs` saved under eval-data/<site>/build/. It sends no request and spends nothing, so run it after any
 * step to see where each site stands. Every count uses the pipeline's own functions from ../dist/index.js (run
 * `pnpm --filter @cio/course-builder build` first), so the report and the build never disagree:
 *   - rung reached, from each corpus page's `rung`: 1 documentation, 2 product explanation, 3 media and files, 4 nothing
 *     readable (only what the person typed can be used)
 *   - pages and words read on rung 2, and teachable pages and words after the corpus rules
 *   - the courses the material supports: `courseCapacity` on the pages the planner may teach from (`planningPages`,
 *     with the stored cards when the understand step ran), against the courses in the stored plan
 *   - cost and seconds from cost.json
 *   - groundedness, when `build-site.mjs --step=judge --course=<n>` was run for the site (paid, about $0.10 a lesson,
 *     needs approval first), over all judged lessons and over the lessons built from product pages (rung 2 or 3); a
 *     judgment saved before the current plan.json is left out and its course listed in `staleJudgments`
 * Targets: every site that does not refuse us builds at least one course; groundedness at or above 98% on
 * product-page lessons; no site builds more courses than its material supports (a person checks the list).
 * Run: node eval/customer-report.mjs [--only=domain,domain]
 * Writes eval-data/customer-report.json.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const sites = JSON.parse(readFileSync(join(ROOT, 'eval', 'sites-icp.json'), 'utf8'));
const only = option('only', null)?.split(',');
const domains = sites.split.customer.filter((domain) => !only || only.includes(domain));

const { courseCapacity, groundednessScore, MAX_COURSES, planningPages, rungOf, teachablePages } = await import(
  '../dist/index.js'
);

function buildFile(domain, name) {
  return join(ROOT, 'eval-data', domain, 'build', name);
}

function load(domain, name) {
  const path = buildFile(domain, name);
  if (!existsSync(path)) return null;

  const raw = readFileSync(path);

  return JSON.parse(name.endsWith('.gz') ? gunzipSync(raw).toString('utf8') : raw.toString('utf8'));
}

/** Pages and their words, all and teachable, on one rung of a stored corpus. */
function rungMeasure(corpus, rung) {
  const pages = corpus.pages.filter((page) => rungOf(page) === rung);
  const teachable = teachablePages({ ...corpus, pages });
  const words = (list) => list.reduce((sum, page) => sum + page.wordCount, 0);

  return {
    pagesRead: pages.length,
    wordsRead: words(pages),
    teachablePages: teachable.length,
    teachableWords: words(teachable)
  };
}

/** The lesson keys of a planned course that teach from a product page or a file (rung 2 or 3). */
function productPageLessons(coursePlan, corpus) {
  const rungByPage = new Map(corpus.pages.map((page) => [page.pageId, rungOf(page)]));
  const lessons = coursePlan?.sections.flatMap((section) => section.lessons) ?? [];

  return new Set(
    lessons
      .filter((lesson) => lesson.sources.some((source) => (rungByPage.get(source.pageId) ?? 1) > 1))
      .map((lesson) => lesson.key)
  );
}

function rounded(score) {
  return score.claims ? Number(score.groundedness.toFixed(4)) : null;
}

/** Groundedness over every judged claim, and over the claims of lessons built from product pages. */
function groundedness(judged, plan, corpus) {
  const all = [];
  const fromProductPages = [];
  for (const entry of judged) {
    const productLessons = productPageLessons(plan?.plans?.[entry.courseIndex], corpus);
    for (const [lessonKey, claims] of Object.entries(entry.result.byLesson ?? {})) {
      all.push(...claims);
      if (productLessons.has(lessonKey)) fromProductPages.push(...claims);
    }
  }

  return { all: rounded(groundednessScore(all)), productPages: rounded(groundednessScore(fromProductPages)) };
}

function report(domain) {
  const map = load(domain, 'sources.json');
  const reads = load(domain, 'read.json.gz');
  const prepared = load(domain, 'prepared.json.gz');
  const plan = load(domain, 'plan.json');
  const costs = load(domain, 'cost.json');
  const understanding = load(domain, 'understanding.json.gz');
  const planSavedAt = plan ? statSync(buildFile(domain, 'plan.json')).mtimeMs : 0;
  const allJudged = Array.from({ length: MAX_COURSES }, (_, courseIndex) => ({
    courseIndex,
    result: load(domain, `judged-${courseIndex + 1}.json`),
    stale: existsSync(buildFile(domain, `judged-${courseIndex + 1}.json`))
      ? statSync(buildFile(domain, `judged-${courseIndex + 1}.json`)).mtimeMs < planSavedAt
      : false
  })).filter((entry) => entry.result);
  const judged = allJudged.filter((entry) => !entry.stale);
  const row = {
    domain,
    stage: map ? (reads ? (prepared ? (plan ? 'planned' : 'prepared') : 'read') : 'discovered') : 'not run'
  };
  if (!map) return row;

  row.sources = map.sources.map((source) => `${source.kind}:${source.access}`);
  row.skipped = map.skipped.map((entry) => entry.reason);
  if (!reads || !prepared) return row;

  const corpus = prepared.corpus;
  const cards = new Map((understanding?.cards ?? []).map((card) => [card.pageId, card]));
  const chosen = understanding ? planningPages(prepared, cards) : { pages: teachablePages(corpus) };
  const capacity = courseCapacity(chosen.pages, MAX_COURSES, cards);
  const rungs = [1, 2, 3].filter((rung) => rungMeasure(corpus, rung).teachablePages > 0);
  row.rungs = rungs.length ? rungs : [4];
  row.rung2 = rungMeasure(corpus, 2);
  row.teachableWords = teachablePages(corpus).reduce((sum, page) => sum + page.wordCount, 0);
  row.plannableWords = chosen.pages.reduce((sum, page) => sum + page.wordCount, 0);
  row.gate = prepared.gate.reason;
  row.coursesSupported = prepared.gate.passed ? capacity.max : 0;
  row.productCoursesSupported = prepared.gate.passed ? capacity.productMax : 0;
  row.coursesPlanned = plan?.plans?.length ?? null;
  row.overPlanned = row.coursesPlanned !== null && row.coursesPlanned > row.coursesSupported;
  row.costUsd = costs
    ? Number(
        Object.values(costs.spentByStep ?? costs.byStep)
          .reduce((sum, cost) => sum + cost, 0)
          .toFixed(2)
      )
    : null;
  row.seconds = costs ? Object.values(costs.seconds).reduce((sum, value) => sum + value, 0) : null;
  row.groundedness = judged.length ? groundedness(judged, plan, corpus) : null;
  row.staleJudgments = allJudged.filter((entry) => entry.stale).map((entry) => entry.courseIndex + 1);

  return row;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = domains.map(report);
  const reached = rows.filter((row) => (row.coursesSupported ?? 0) >= 1).length;
  const lines = rows.map(
    (row) =>
      `${row.domain.padEnd(22)} ${String(row.stage).padEnd(10)} rungs=${(row.rungs ?? []).join(',') || '-'} rung2=${row.rung2 ? `${row.rung2.pagesRead}p/${row.rung2.wordsRead}w` : '-'} words=${row.teachableWords ?? '-'} supported=${row.coursesSupported ?? '-'} planned=${row.coursesPlanned ?? '-'}${row.overPlanned ? ' OVER' : ''} cost=${row.costUsd ?? '-'} s=${row.seconds ?? '-'} grounded=${row.groundedness?.all ?? '-'} product-grounded=${row.groundedness?.productPages ?? '-'}`
  );
  console.log(lines.join('\n'));
  console.log(`\n${reached}/${rows.length} sites have material for at least one course`);
  mkdirSync(join(ROOT, 'eval-data'), { recursive: true });
  writeFileSync(join(ROOT, 'eval-data', 'customer-report.json'), `${JSON.stringify({ rows }, null, 2)}\n`);
}
