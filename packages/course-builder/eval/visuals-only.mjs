/**
 * Writes only the lesson visuals of one finished course and places those that pass into a copy of it, so the visuals
 * request can be judged without rewriting lessons. Reads the lessons from <data>/<site>/build-<base>/finished-<course>.json
 * and the corpus's locale like quiz-only.mjs (build-<plan-base>, build-<base>, build-spec, then build). One request a
 * finished section; the visuals are checked against their lessons and placed as the finish stage does, with the visual
 * kit page entry of the lesson block catalogue the jobs worker gives (`courseBuilderBlockCatalogue` in packages/core,
 * so run it with tsx). Spends real tokens: needs ANTHROPIC_API_KEY. Writes <data>/<site>/build-<variant>/finished-<course>.json,
 * visuals-cost.json and drafts.json: each section's answer as the model wrote it, what the checks kept and dropped, and
 * the text of each lesson as the request showed it, so a drop can be read without paying again.
 * `--dry` sends nothing and needs no key or variant: it prints each section's request size in characters and the most
 * it can cost. `--section=<key>` asks for one finished section only. `--data=<dir>` reads and writes the eval data there
 * instead of eval-data.
 * Run: ../core/node_modules/.bin/tsx eval/visuals-only.mjs --site=<domain> --variant=<name> [--base=sonnet] [--plan-base=<name>] [--course=1]
 *   [--section=<key>] [--dry] [--data=<dir>]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import {
  placeReinforcement,
  RoutedClient,
  sectionVisuals,
  visualLessonText,
  visualsPrompt,
  visualsRequestMaxUsd,
  VISUALS_SYSTEM
} from '../dist/index.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const site = option('site', null);
const variant = option('variant', null);
const base = option('base', 'sonnet');
const courseNumber = Number(option('course', 1));
const sectionKey = option('section', null);
const data = option('data', join(ROOT, 'eval-data'));
const dry = argv.includes('--dry');
if (!site || (!variant && !dry)) throw new Error('--site and --variant are required');
if (!dry && !process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const planBase = option('plan-base', base);
const dirs = [`build-${planBase}`, `build-${base}`, 'build-spec', 'build'].map((name) => join(data, site, name));
const read = (name) => {
  const path = dirs.map((dir) => join(dir, name)).find((candidate) => existsSync(candidate));
  if (!path) throw new Error(`${name} is missing for ${site}`);

  return JSON.parse(name.endsWith('.gz') ? gunzipSync(readFileSync(path)) : readFileSync(path, 'utf8'));
};

const finishedPath = join(data, site, `build-${base}`, `finished-${courseNumber}.json`);
if (!existsSync(finishedPath)) throw new Error(`finished-${courseNumber}.json is missing in build-${base} for ${site}`);
const out = join(data, site, `build-${variant}`);
if (resolve(join(out, `finished-${courseNumber}.json`)) === resolve(finishedPath))
  throw new Error(
    `--variant=${variant} would overwrite build-${base}'s finished-${courseNumber}.json: name another variant`
  );
const finished = JSON.parse(readFileSync(finishedPath, 'utf8'));
const locale = read('prepared.json.gz').corpus.locale;
const sections = finished.course.sections.filter((section) => !sectionKey || section.key === sectionKey);
if (!sections.length) throw new Error(`finished-${courseNumber}.json has no section ${sectionKey}`);

if (dry) {
  for (const section of sections) {
    const prompt = visualsPrompt(section, section.lessons);
    console.log(
      JSON.stringify({
        site,
        section: section.key,
        lessons: section.lessons.length,
        locale,
        systemChars: VISUALS_SYSTEM.length,
        promptChars: prompt.length,
        requestChars: VISUALS_SYSTEM.length + JSON.stringify([{ type: 'text', text: prompt }]).length,
        maxCostUsd: Number(visualsRequestMaxUsd(prompt).toFixed(4))
      })
    );
  }
  process.exit(0);
}

const catalogue = (await import('../../core/src/services/course-builder/export.ts')).courseBuilderBlockCatalogue();
if (!catalogue.some((entry) => entry.by === 'page' && !!entry.pages.visual))
  throw new Error('the lesson block catalogue has no visual page entry');
const client = new RoutedClient({
  apiKey: process.env.ANTHROPIC_API_KEY,
  budget: { limitUsd: 3, spentUsd: 0 }
});
const startedAt = Date.now();
const drafts = new Map();
const recording = (sectionKey) => ({
  modelFor: (role) => client.modelFor(role),
  structured: async (request) => {
    const draft = await client.structured(request);
    drafts.set(sectionKey, draft);
    return draft;
  }
});
const written = await Promise.all(
  sections.map((section) => sectionVisuals(recording(section.key), section, section.lessons, { locale }))
);
const visuals = written.flatMap((entry) => entry.visuals);
const placed = placeReinforcement(
  finished.course,
  { questions: [], decks: [], visuals },
  catalogue,
  () => [],
  undefined,
  {
    locale
  }
);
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
  sections: sections.length,
  lessons: sections.reduce((sum, section) => sum + section.lessons.length, 0),
  written: visuals.map(({ lessonKey, visual }) => ({ lessonKey, kind: visual.kind })),
  dropped: written.flatMap((entry) =>
    entry.dropped.map(({ sectionKey: section, lessonKey, kind, problems }) => ({ section, lessonKey, kind, problems }))
  ),
  skippedSections: written.flatMap((entry) => entry.skippedSections),
  removed: placed.removed,
  placed: placed.visuals,
  requests: client.ledger.entries.length,
  ...tokens,
  seconds: Math.round((Date.now() - startedAt) / 1000),
  costUsd: Number(client.ledger.totalCostUsd.toFixed(4))
};
mkdirSync(out, { recursive: true });
writeFileSync(join(out, `finished-${courseNumber}.json`), `${JSON.stringify({ course: placed.course }, null, 2)}\n`);
writeFileSync(join(out, 'visuals-cost.json'), `${JSON.stringify(summary, null, 2)}\n`);
writeFileSync(
  join(out, 'drafts.json'),
  `${JSON.stringify(
    sections.map((section, index) => ({
      section: section.key,
      draft: drafts.get(section.key) ?? null,
      checked: written[index],
      texts: Object.fromEntries(section.lessons.map((lesson) => [lesson.key, visualLessonText(lesson)]))
    })),
    null,
    2
  )}\n`
);
console.log(JSON.stringify(summary));
