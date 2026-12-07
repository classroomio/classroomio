/**
 * Measures the plan on the gold organisation's snapshot (eval-data/energis, git-ignored): builds the corpus from its
 * 140 knowledge-base pages, makes page cards (the gold corpus's card cost), the glossary, the course list and one
 * section plan per course, then judges how much of the gold course the plan covers (`judgeCoverage` with the pinned
 * judge in coverage-judge.mjs, target ≥ 90%).
 * Spends real tokens: needs ANTHROPIC_API_KEY. `--reuse-cards` reuses eval-data/energis/cards.json from an earlier run.
 * Writes eval-data/energis/plan-result.json. Progress every 30 s: the stage running, time and cost so far.
 * `--planner-model` and `--planner-effort` plan with another model or effort and write plan-result-<model>-<effort>-<run>.json,
 * `--run` naming the run. `--sections-model`, `--sections-effort` and `--sections-max-tokens` plan the sections with
 * another model, effort or output limit than the course list. `--course-list=<plan-result file>` takes the course list
 * of an earlier run instead of planning one, so two section planners are compared on the same list. With an explicit
 * `--run` or `--course-list` and no override, the result is plan-result-default[-listed]-<run>.json; a result path equal
 * to the `--course-list` file stops the run before it spends anything.
 * Run: node eval/plan-gold.mjs [--courses=4] [--reuse-cards] [--planner-effort=high] [--run=1]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildCorpus,
  buildGlossary,
  RoutedClient,
  pageCards,
  planCourseList,
  planCourses,
  sectionBriefs,
  teachablePages,
  UsageLedger
} from '../dist/index.js';

import { judgeCoveragePinned } from './coverage-judge.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const DATA = join(ROOT, 'eval-data', 'energis');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const courseCount = Number(option('courses', 4));
const reuseCards = argv.includes('--reuse-cards');
const ANSWERS = {
  firstOutcome: 'onboard-customers',
  jobRole: 'customer-education',
  companySize: '51-200',
  learningMethod: 'help-docs'
};

if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const plannerEffort = option('planner-effort', null);
const plannerModel = option('planner-model', null);
const runName = option('run', '1');
const plannerOverride = {
  ...(plannerEffort ? { effort: plannerEffort } : {}),
  ...(plannerModel ? { model: plannerModel } : {})
};
const sectionsModel = option('sections-model', null);
const sectionsEffort = option('sections-effort', null);
const sectionsMaxTokens = option('sections-max-tokens', null);
const sectionsOverride = {
  ...(sectionsEffort ? { effort: sectionsEffort } : {}),
  ...(sectionsModel ? { model: sectionsModel } : {}),
  ...(sectionsMaxTokens ? { maxTokens: Number(sectionsMaxTokens) } : {})
};
const storedCourseList = option('course-list', null);
const variant = [
  plannerModel,
  plannerEffort,
  ...(sectionsModel || sectionsEffort || sectionsMaxTokens
    ? ['sections', sectionsModel, sectionsEffort, sectionsMaxTokens && `${sectionsMaxTokens}tokens`]
    : [])
]
  .filter(Boolean)
  .join('-');
const explicitRun = argv.some((arg) => arg.startsWith('--run='));
const resultName =
  variant || explicitRun || storedCourseList
    ? `plan-result-${[variant || 'default', storedCourseList && 'listed'].filter(Boolean).join('-')}-${runName}.json`
    : 'plan-result.json';
const resultPath = join(DATA, resultName);
if (storedCourseList && resolve(DATA, storedCourseList) === resultPath) {
  throw new Error(`the result ${resultName} would overwrite --course-list=${storedCourseList}: pass another --run`);
}

const ledger = new UsageLedger();
const client = new RoutedClient({
  apiKey: process.env.ANTHROPIC_API_KEY,
  ledger,
  roleModels: { planner: plannerOverride, sectionPlanner: { ...plannerOverride, ...sectionsOverride } }
});
const RETRY_MARKER = 'Your previous plan had these problems';
const SPEC_PROBLEM = /teaches|is served by no lesson|is taught by both/;
const sectionPlanCalls = [];
const recordingSections = {
  async structured(request) {
    const draft = await client.structured(request);
    const prompt = request.content[0].text;
    const problems = prompt.includes(RETRY_MARKER)
      ? prompt
          .slice(prompt.indexOf(RETRY_MARKER))
          .split('\n')
          .slice(1)
          .map((line) => line.replace(/^- /, ''))
      : [];
    sectionPlanCalls.push({
      retry: problems.length > 0,
      problems,
      lessons: draft.sections.reduce((sum, section) => sum + section.lessons.length, 0)
    });

    return draft;
  }
};

/** First-try spec quality: the lessons first planned, and those a retry named for a spec problem. */
function firstTrySpec() {
  const specProblems = sectionPlanCalls.flatMap((call) =>
    call.problems.filter((problem) => SPEC_PROBLEM.test(problem))
  );
  const named = new Set(
    specProblems
      .filter((problem) => !problem.includes('is served by no lesson'))
      .flatMap((problem) => [...problem.matchAll(/"([^"]+)"/g)].map((match) => match[1]))
  );
  const lessons = sectionPlanCalls.filter((call) => !call.retry).reduce((sum, call) => sum + call.lessons, 0);

  return {
    lessons,
    lessonsWithSpecProblems: named.size,
    validShare: lessons ? Number(((lessons - named.size) / lessons).toFixed(3)) : null,
    objectivesUnserved: specProblems.filter((problem) => problem.includes('is served by no lesson')).length,
    specProblems
  };
}

const startedAt = Date.now();
const costByRole = () =>
  client.ledger.entries.reduce((acc, entry) => ({ ...acc, [entry.role]: (acc[entry.role] ?? 0) + entry.costUsd }), {});
const totalCost = () => client.ledger.entries.reduce((sum, entry) => sum + entry.costUsd, 0);
let stage = 'starting';
const timer = setInterval(() => {
  console.log(
    `[progress ${Math.round((Date.now() - startedAt) / 1000)}s] ${stage}; ${client.ledger.entries.length} requests, $${totalCost().toFixed(3)} so far`
  );
}, 30_000);
const step = (name) => {
  stage = name;
  console.log(`${Math.round((Date.now() - startedAt) / 1000)}s: ${name} ($${totalCost().toFixed(3)} so far)`);
};

const knowledgeBase = JSON.parse(readFileSync(join(DATA, 'knowledge-base.json'), 'utf8'));
const sourcePages = knowledgeBase.map((entry, index) => ({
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
}));
const corpus = buildCorpus(sourcePages, 'en');
const pages = teachablePages(corpus);
const pagesById = new Map(pages.map((page) => [page.pageId, page]));
const productPages = JSON.parse(readFileSync(join(DATA, 'product-pages.json'), 'utf8')).map((entry) => ({
  pageId: entry.url,
  title: entry.title,
  text: `${entry.summary ?? ''}\n${entry.markdown ?? ''}`
}));
console.log(
  `corpus: ${corpus.pages.length} pages, ${pages.length} teachable, excluded ${JSON.stringify(corpus.excluded)}`
);

const cardsPath = join(DATA, 'cards.json');
let cards;
if (reuseCards && existsSync(cardsPath)) {
  cards = new Map(JSON.parse(readFileSync(cardsPath, 'utf8')).map((card) => [card.pageId, card]));
  step(`reusing ${cards.size} cards`);
} else {
  step('page cards');
  const run = await pageCards(client, pages);
  cards = run.cards;
  writeFileSync(cardsPath, JSON.stringify([...cards.values()]));
  console.log(`cards: ${cards.size}, failures ${run.failures.length}, $${(costByRole().card ?? 0).toFixed(4)}`);
}
const glossary = buildGlossary(cards.values());

const input = { pages, cards, productPages, answers: ANSWERS, courseCount, material: 'documentation', locale: 'en' };
step('course list');
const courseList = storedCourseList
  ? JSON.parse(readFileSync(join(DATA, storedCourseList), 'utf8')).courseList
  : await planCourseList(client, input);
console.log(
  JSON.stringify(
    courseList.courses.map((course) => `${course.title} [${course.area}] ${course.pageIds.length} pages`),
    null,
    1
  )
);
console.log(
  `coverage: ${courseList.coverage.used.length} used, ${courseList.coverage.excluded.length} excluded, ${courseList.coverage.unplaced.length} unplaced; issues ${JSON.stringify(courseList.issues)}`
);

step('section plans');
const plans = await planCourses(recordingSections, input, courseList, glossary);
const briefs = plans.flatMap((plan) => sectionBriefs(plan, pagesById, glossary));

step('coverage judge');
const gold = JSON.parse(readFileSync(join(DATA, 'gold-course.json'), 'utf8'));
const candidate = {
  courses: plans.map((plan) => ({
    title: plan.title,
    sections: plan.sections.map((section) => ({
      title: section.title,
      lessons: section.lessons.map((lesson) => lesson.title)
    }))
  }))
};
const { result: coverage, costUsd: judgeCostUsd } = await judgeCoveragePinned(
  process.env.ANTHROPIC_API_KEY,
  gold,
  candidate
);
clearInterval(timer);

const summary = {
  seconds: Math.round((Date.now() - startedAt) / 1000),
  costUsd: Number((totalCost() + judgeCostUsd).toFixed(4)),
  judgeCostUsd: Number(judgeCostUsd.toFixed(4)),
  costByRole: Object.fromEntries(Object.entries(costByRole()).map(([role, cost]) => [role, Number(cost.toFixed(4))])),
  requests: client.ledger.entries.length,
  planner: variant || 'default',
  plannerCalls: client.ledger.entries
    .filter((entry) => entry.role === 'planner' || entry.role === 'sectionPlanner')
    .map((entry) => ({ role: entry.role, seconds: Math.round(entry.durationMs / 1000), output: entry.outputTokens })),
  goldCoverage: coverage.score,
  verdicts: {
    covered: coverage.covered,
    partial: coverage.partial,
    missing: coverage.missing,
    unknown: coverage.unknown
  },
  courses: plans.map((plan) => ({
    title: plan.title,
    sections: plan.sections.length,
    lessons: plan.sections.reduce((sum, section) => sum + section.lessons.length, 0),
    issues: plan.issues,
    warnings: plan.warnings ?? [],
    taughtItems: plan.sections.flatMap((section) => section.lessons).map((lesson) => lesson.teaches?.length ?? 0),
    openQuestions: plan.openQuestions.length
  })),
  firstTrySpec: firstTrySpec(),
  listIssues: courseList.issues,
  pageCoverage: {
    used: courseList.coverage.used.length,
    excluded: courseList.coverage.excluded.length,
    unplaced: courseList.coverage.unplaced.length
  },
  briefs: briefs.length
};
writeFileSync(
  resultPath,
  `${JSON.stringify({ summary, courseList, plans, judgement: coverage.judgement, candidate }, null, 2)}\n`
);
console.log(JSON.stringify(summary, null, 2));
