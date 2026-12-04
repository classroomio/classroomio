/**
 * Writes one course of the gold plan end to end: the sections with citations, each section's check, the final quiz and
 * practice tasks, and the screenshots of the cited pages. Uses eval-data/energis/plan-result.json and
 * cards.json from `plan-gold.mjs`, so only writing is paid for. Spends real tokens: needs ANTHROPIC_API_KEY.
 * Writes eval-data/energis/written-course.json (the package course and the report) and written-course.html, a
 * preview to read. Progress every 30 s.
 * `--section=<title part>` rewrites only the matching sections and merges them into the course an earlier run saved
 * under the same `--out` name. The merged report recounts images and videos and leaves the counters it cannot split by
 * section null.
 * `--data=<folder in eval-data>` reads and writes a copy of the gold snapshot; `--writer-effort` writes at another effort.
 * `--plan=<file>` writes from another plan file than plan-result.json; `--out=<name>` writes <name>.json and <name>.html
 * instead of written-course. The summary lists how the lessons measured against their specs, when the plan has them.
 * Run: node eval/write-gold.mjs [--course=<course key or title part>] [--section=<title part>] [--data=energis]
 *   [--writer-effort=high] [--plan=plan-result.json] [--out=written-course]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildCorpus,
  buildGlossary,
  RoutedClient,
  CONFORMANCE_CHECKS,
  REWRITE_CHECKS,
  courseGlossary,
  sectionBriefs,
  writeCourse,
  ZPackageCourse
} from '../dist/index.js';

import { mergedReport } from './merge-sections.mjs';
import { courseHtml } from './preview.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const DATA = join(ROOT, 'eval-data', option('data', 'energis'));
const writerEffort = option('writer-effort', null);
const wanted = option('course', 'admin').toLowerCase();
const planFile = option('plan', 'plan-result.json');
const outName = option('out', 'written-course');

if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const client = new RoutedClient({
  apiKey: process.env.ANTHROPIC_API_KEY,
  roleModels: writerEffort ? { writer: { effort: writerEffort } } : undefined
});
const startedAt = Date.now();
const totalCost = () => client.ledger.entries.reduce((sum, entry) => sum + entry.costUsd, 0);
const timer = setInterval(() => {
  console.log(
    `[progress ${Math.round((Date.now() - startedAt) / 1000)}s] ${client.ledger.entries.length} requests done, $${totalCost().toFixed(3)} so far`
  );
}, 30_000);

const knowledgeBase = JSON.parse(readFileSync(join(DATA, 'knowledge-base.json'), 'utf8'));
const corpus = buildCorpus(
  knowledgeBase.map((entry, index) => ({
    id: entry.id,
    url: entry.url,
    title: entry.title,
    kind: 'page',
    summary: null,
    labels: [],
    parentId: entry.parentId ?? null,
    position: index,
    order: index,
    depth: entry.path.length,
    path: entry.path,
    updatedAt: entry.updatedAt ?? null,
    locale: 'en',
    content: { format: 'html', text: entry.html }
  })),
  'en'
);
const pagesById = new Map(corpus.pages.map((page) => [page.pageId, page]));
const cards = JSON.parse(readFileSync(join(DATA, 'cards.json'), 'utf8'));
const glossary = buildGlossary(cards);
const { plans } = JSON.parse(readFileSync(join(DATA, planFile), 'utf8'));
const plan = plans.find((entry) => `${entry.course.key} ${entry.title}`.toLowerCase().includes(wanted));
if (!plan) throw new Error(`No planned course matches "${wanted}"`);

const briefs = sectionBriefs(plan, pagesById, glossary);
const fetchedAt = JSON.parse(readFileSync(join(DATA, 'meta.json'), 'utf8')).capturedAt;
console.log(
  `writing "${plan.title}": ${briefs.length} sections, ${briefs.reduce((sum, brief) => sum + brief.lessons.length, 0)} lessons`
);

const courseNames = courseGlossary(glossary, new Set(plan.course.pageIds));
const onlySection = option('section', null)?.toLowerCase();
const written = onlySection
  ? await rewriteSections(onlySection)
  : await writeCourse(client, { plan, briefs, glossary: courseNames, fetchedAt });

/**
 * Rewrites only the sections whose title contains `part`, the way `writeCourse` writes every section, and merges them
 * into the course saved by an earlier run, in planned order, so the other sections are not paid for again.
 */
async function rewriteSections(part) {
  const saved = JSON.parse(readFileSync(join(DATA, `${outName}.json`), 'utf8')).written;
  const targets = briefs.filter((brief) => brief.section.title.toLowerCase().includes(part));
  if (!targets.length) throw new Error(`No planned section matches "${part}"`);

  const rewritten = await writeCourse(client, { plan, briefs: targets, glossary: courseNames, fetchedAt });
  const ofTargets = (issue) => targets.some((brief) => issue.includes(brief.section.title));
  const issues = [...saved.issues.filter((issue) => !ofTargets(issue)), ...rewritten.issues.filter(ofTargets)];

  const replaced = new Set(rewritten.course.sections.map((section) => section.key));
  const order = (key) => briefs.findIndex((candidate) => candidate.section.key === key);
  const sections = [
    ...saved.course.sections.filter((existing) => !replaced.has(existing.key)),
    ...rewritten.course.sections
  ].sort((left, right) => order(left.key) - order(right.key));
  const course = { ...saved.course, sections };
  const { gaps, stats } = mergedReport(saved, rewritten, course, replaced);

  const targetLessonKeys = new Set(targets.flatMap((brief) => brief.lessons.map((lesson) => lesson.key)));
  const untouched = (lessonKey) => !targetLessonKeys.has(lessonKey);
  const before = saved.conformance ?? { lessons: [], rewritten: [], improved: [] };
  const after = rewritten.conformance ?? { lessons: [], rewritten: [], improved: [] };
  const conformance = {
    lessons: [...before.lessons.filter((entry) => untouched(entry.lessonKey)), ...after.lessons],
    rewritten: [...before.rewritten.filter(untouched), ...after.rewritten],
    improved: [...before.improved.filter(untouched), ...after.improved]
  };

  return { ...saved, course, gaps, stats, issues, conformance };
}
clearInterval(timer);

const valid = ZPackageCourse.safeParse(written.course);
const lessons = written.course.sections.flatMap((section) => section.lessons);
const blocks = lessons.flatMap((lesson) => lesson.blocks);
const textBlocks = blocks.filter((block) => block.type === 'text' || block.type === 'callout');
const byRole = client.ledger.entries.reduce(
  (acc, entry) => ({ ...acc, [entry.role]: (acc[entry.role] ?? 0) + entry.costUsd }),
  {}
);
const cacheRead = client.ledger.entries.reduce((sum, entry) => sum + entry.cacheReadTokens, 0);
const summary = {
  course: written.course.title,
  seconds: Math.round((Date.now() - startedAt) / 1000),
  costUsd: Number(totalCost().toFixed(4)),
  costByRole: Object.fromEntries(Object.entries(byRole).map(([role, cost]) => [role, Number(cost.toFixed(4))])),
  requests: client.ledger.entries.length,
  cacheReadTokens: cacheRead,
  validPackageCourse: valid.success,
  sections: written.course.sections.length,
  plannedSections: briefs.length,
  lessons: lessons.length,
  plannedLessons: briefs.reduce((sum, brief) => sum + brief.lessons.length, 0),
  textBlocks: textBlocks.length,
  citedTextBlocks: textBlocks.filter((block) => block.citations.length).length,
  citedSourceBlocks: new Set(textBlocks.flatMap((block) => block.citations.flatMap((citation) => citation.blockIds)))
    .size,
  sectionCheckQuestions: written.course.sections.map((section) => section.check.length),
  finalQuiz: written.course.finalQuiz.length,
  practiceTasks: written.course.practiceTasks.length,
  questionTypes: [...written.course.sections.flatMap((section) => section.check), ...written.course.finalQuiz].reduce(
    (acc, question) => ({ ...acc, [question.type]: (acc[question.type] ?? 0) + 1 }),
    {}
  ),
  stats: written.stats,
  gaps: written.gaps.length,
  issues: written.issues,
  conformance: conformanceSummary(written.conformance)
};

/** Pass rates by check, how many lessons were rewritten and kept, and the model's verdicts on the taught items. */
function conformanceSummary(conformance) {
  if (!conformance?.lessons.length) return null;

  const failing = (check) =>
    conformance.lessons.filter((entry) => entry.failures.some((failure) => failure.check === check)).length;
  const verdicts = conformance.lessons.flatMap((entry) => Object.values(entry.stated));

  return {
    lessons: conformance.lessons.length,
    passingAll: conformance.lessons.filter((entry) => !entry.failures.length).length,
    passingRewriteChecks: conformance.lessons.filter(
      (entry) => !entry.failures.some((failure) => REWRITE_CHECKS.has(failure.check))
    ).length,
    failingByCheck: Object.fromEntries(CONFORMANCE_CHECKS.map((check) => [check, failing(check)])),
    rewritten: conformance.rewritten.length,
    improved: conformance.improved.length,
    stated: {
      yes: verdicts.filter((v) => v === 'yes').length,
      partly: verdicts.filter((v) => v === 'partly').length,
      no: verdicts.filter((v) => v === 'no').length
    },
    words: conformance.lessons.map((entry) => entry.words)
  };
}

const html = courseHtml(written.course);

writeFileSync(join(DATA, `${outName}.json`), `${JSON.stringify({ summary, written, plan }, null, 2)}\n`);
writeFileSync(join(DATA, `${outName}.html`), html);
console.log(JSON.stringify(summary, null, 2));
