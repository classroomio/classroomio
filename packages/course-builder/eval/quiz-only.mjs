/**
 * Writes only the quizzes of one planned course (section checks, final quiz, practice tasks) and puts them into a copy
 * of another variant's finished course, so quiz changes can be judged without rewriting lessons. Reads the plan and
 * corpus together from the first build directory that has a plan (build-<plan-base>, build-<base>, build-spec, then
 * build), and fails when that directory has no corpus. Reads the lessons from
 * eval-data/<site>/build-<base>/finished-<course>.json only. Finishing merges small sections, so each planned section's
 * check goes on the finished section that holds its lessons. Spends real tokens: needs ANTHROPIC_API_KEY. Writes
 * eval-data/<site>/build-<variant>/finished-<course>.json and quiz-cost.json, which must not be the base's directory, and
 * writes nothing when any section's quiz request fails.
 * `--reinforce` gives the quiz requests the lesson block catalogue the jobs worker gives them (`courseBuilderBlockCatalogue`
 * in packages/core, so run it with tsx), so a second request a section writes in-lesson questions and key terms; these are checked and
 * placed in the base lessons as the finish stage does, with the course's matching game, and counted in quiz-cost.json. `--plan-base=<name>` reads the
 * plan from build-<name> first, for a base built on another variant's plan.
 * Run: node eval/quiz-only.mjs --site=<domain> --variant=<name> [--base=sonnet] [--course=1] [--reinforce]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import {
  briefCitations,
  checkReinforcement,
  corpusBlockLookup,
  courseBriefs,
  courseQuizOf,
  placeReinforcement,
  reinforcementAsk,
  finalQuestionShares,
  RoutedClient,
  sectionQuiz,
  withoutRetested,
  MIN_FINAL_QUESTIONS
} from '../dist/index.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const site = option('site', null);
const variant = option('variant', null);
const base = option('base', 'sonnet');
const courseNumber = Number(option('course', 1));
if (!site || !variant) throw new Error('--site and --variant are required');
if (variant === base)
  throw new Error(`--variant=${variant} would overwrite the base's finished course: pick another name`);
if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const planBase = option('plan-base', base);
const dirs = [`build-${planBase}`, `build-${base}`, 'build-spec', 'build'].map((name) =>
  join(ROOT, 'eval-data', site, name)
);
const buildDir = dirs.find((dir) => existsSync(join(dir, 'plan.json')));
if (!buildDir) throw new Error(`plan.json is missing for ${site}`);
if (!existsSync(join(buildDir, 'prepared.json.gz'))) {
  throw new Error(`${buildDir} has a plan but no prepared.json.gz: the plan and corpus must come from the same build`);
}

const plan = JSON.parse(readFileSync(join(buildDir, 'plan.json'), 'utf8')).plans[courseNumber - 1];
const corpus = JSON.parse(gunzipSync(readFileSync(join(buildDir, 'prepared.json.gz')))).corpus;
const briefs = courseBriefs(plan, corpus, []);
const catalogue = argv.includes('--reinforce')
  ? (await import('../../core/src/services/course-builder/export.ts')).courseBuilderBlockCatalogue()
  : [];
const ask = reinforcementAsk(catalogue);
const finishedPath = join(ROOT, 'eval-data', site, `build-${base}`, `finished-${courseNumber}.json`);
if (!existsSync(finishedPath)) throw new Error(`finished-${courseNumber}.json is missing in build-${base} for ${site}`);
const finished = JSON.parse(readFileSync(finishedPath, 'utf8'));
const client = new RoutedClient({
  apiKey: process.env.ANTHROPIC_API_KEY,
  budget: { limitUsd: 3, spentUsd: 0 }
});
const startedAt = Date.now();
const timer = setInterval(
  () =>
    console.log(
      `[progress ${Math.round((Date.now() - startedAt) / 1000)}s] ${client.ledger.entries.length} requests, $${client.ledger.totalCostUsd.toFixed(3)}`
    ),
  30_000
);

const failed = (what) => (error) => {
  console.log(`${what} failed: ${error.message}`);
  return null;
};
const finalShares = finalQuestionShares(briefs);
const sectionQuizzes = await Promise.all(
  briefs.map((brief, index) =>
    sectionQuiz(client, brief, finalShares[index], undefined, ask).catch(failed(`quiz of ${brief.section.key}`))
  )
);
clearInterval(timer);
const failedSections = briefs.filter((_, index) => !sectionQuizzes[index]).map((brief) => brief.section.key);
if (failedSections.length) {
  const spent = client.ledger.totalCostUsd.toFixed(3);
  throw new Error(`quiz requests failed for ${failedSections.join(', ')} ($${spent} spent): nothing written`);
}

const quiz = courseQuizOf(sectionQuizzes);
const checks = sectionQuizzes.map((written) => written.check);
const sectionOfLesson = new Map(
  finished.course.sections.flatMap((section) => section.lessons.map((lesson) => [lesson.key, section.key]))
);
const checkOf = new Map();
const sectionFacts = new Set();
for (const [index, brief] of briefs.entries()) {
  const sectionKey = brief.lessons.map((lesson) => sectionOfLesson.get(lesson.key)).find(Boolean);
  if (!sectionKey) {
    console.log(`check of ${brief.section.key} left out: the finished course has none of its lessons`);
    continue;
  }

  checkOf.set(sectionKey, [...(checkOf.get(sectionKey) ?? []), ...checks[index].questions]);
  for (const factId of checks[index].factIds ?? []) if (factId) sectionFacts.add(factId);
}
const final = quiz
  ? withoutRetested(
      { questions: quiz.finalQuiz, factIds: quiz.finalFactIds, problems: quiz.problems },
      sectionFacts,
      MIN_FINAL_QUESTIONS
    )
  : null;
const quizzed = {
  ...finished.course,
  sections: finished.course.sections.map((section) => ({ ...section, check: checkOf.get(section.key) ?? [] })),
  finalQuiz: final?.questions ?? [],
  practiceTasks: quiz?.practiceTasks ?? []
};
const written = sectionQuizzes.flatMap((entry) => (entry?.reinforcement ? [entry.reinforcement] : []));
const lessonKeys = new Set(sectionOfLesson.keys());
const reinforcement = {
  questions: written.flatMap((entry) => entry.questions).filter((entry) => lessonKeys.has(entry.lessonKey)),
  terms: written.flatMap((entry) => entry.terms).filter((entry) => lessonKeys.has(entry.lessonKey)),
  problems: written.flatMap((entry) => entry.problems),
  skippedSections: written.flatMap((entry) => entry.skippedSections ?? [])
};
const fetchedAt =
  finished.course.sections.flatMap((section) =>
    section.lessons.flatMap((lesson) => lesson.blocks.flatMap((block) => block.citations ?? []))
  )[0]?.fetchedAt ?? new Date().toISOString();
const citationsOf = briefCitations(briefs, fetchedAt);
const checkedReinforcement = written.length
  ? await checkReinforcement(client, reinforcement, corpusBlockLookup(corpus.pages), citationsOf, {
      game: catalogue.some((entry) => entry.by === 'page' && !!entry.pages.practice)
    })
  : null;
const placed = checkedReinforcement ? placeReinforcement(quizzed, checkedReinforcement, catalogue, citationsOf) : null;
const course = placed?.course ?? quizzed;
const dropped = checks.reduce((sum, check) => sum + check.problems.length, 0) + (final?.problems.length ?? 0);
const tokens = client.ledger.entries.reduce(
  (sum, entry) => ({
    input: sum.input + entry.inputTokens + entry.cacheReadTokens + entry.cacheWrite5mTokens + entry.cacheWrite1hTokens,
    output: sum.output + entry.outputTokens
  }),
  { input: 0, output: 0 }
);
const summary = {
  site,
  variant,
  sectionQuestions: course.sections.map((section) => section.check.length),
  finalQuiz: course.finalQuiz.length,
  practiceTasks: course.practiceTasks.length,
  dropped,
  ...(checkedReinforcement && {
    reinforcement: {
      written: {
        questions: written.reduce((sum, entry) => sum + entry.questions.length, 0),
        terms: written.reduce((sum, entry) => sum + entry.terms.length, 0)
      },
      codeDropped: reinforcement.problems,
      checked: {
        questions: checkedReinforcement.questions.length,
        decks: checkedReinforcement.decks.length,
        terms: checkedReinforcement.decks.reduce((sum, deck) => sum + deck.terms.length, 0),
        game: checkedReinforcement.game.map((round) => round.length)
      },
      removed: [...checkedReinforcement.removed, ...placed.removed],
      placed: placed.placed
    }
  }),
  requests: client.ledger.entries.length,
  ...tokens,
  seconds: Math.round((Date.now() - startedAt) / 1000),
  costUsd: Number(client.ledger.totalCostUsd.toFixed(4))
};
const out = join(ROOT, 'eval-data', site, `build-${variant}`);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, `finished-${courseNumber}.json`), `${JSON.stringify({ course }, null, 2)}\n`);
writeFileSync(join(out, 'quiz-cost.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary));
