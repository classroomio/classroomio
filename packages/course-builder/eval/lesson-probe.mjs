/**
 * Writes one lesson of a stored plan with the writer role and prints its text, its citations, the request's tokens and
 * its cost. Spends real tokens: needs ANTHROPIC_API_KEY.
 * Run: node eval/lesson-probe.mjs --site=<domain> [--lesson=<key>] [--course=1] [--base=spec] [--out=<file>]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { courseBriefs, courseGlossary, RoutedClient, writeSection } from '../dist/index.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const site = option('site', null);
const base = option('base', 'spec');
const courseNumber = Number(option('course', 1));
const lessonKey = option('lesson', null);
if (!site) throw new Error('--site is required');
if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const dirs = [`build-${base}`, 'build'].map((name) => join(ROOT, 'eval-data', site, name));
const read = (name) => {
  const path = dirs.map((dir) => join(dir, name)).find((candidate) => existsSync(candidate));
  if (!path) throw new Error(`${name} is missing for ${site}`);

  return JSON.parse(name.endsWith('.gz') ? gunzipSync(readFileSync(path)) : readFileSync(path, 'utf8'));
};

const plan = read('plan.json').plans[courseNumber - 1];
const prepared = read('prepared.json.gz');
const { glossary } = read('understanding.json.gz');
const briefs = courseBriefs(plan, prepared.corpus, glossary);
const brief = briefs.find((entry) => entry.lessons.some((lesson) => lesson.key === lessonKey)) ?? briefs[0];
const key = lessonKey ?? brief.lessons[0].key;
const context = {
  courseTitle: plan.title,
  audience: plan.course.audience,
  outcomes: plan.outcomes,
  glossary: courseGlossary(glossary, new Set(plan.course.pageIds)),
  fetchedAt: new Date().toISOString()
};
const client = new RoutedClient({
  apiKey: process.env.ANTHROPIC_API_KEY,
  budget: { limitUsd: 1, spentUsd: 0 }
});

let raw = [];
const caller = {
  cited: async (request) => (raw = await client.cited(request))
};
const startedAt = Date.now();
const written = await writeSection(caller, context, brief, { only: [key] });
const lesson = written.lessons[0];
const plain = (html) =>
  html
    .replace(/<\/(?:p|li|h[1-6]|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .trim();
const text = lesson
  ? lesson.blocks
      .map(
        (block) =>
          `${block.type === 'callout' ? `> ${block.tone}: ` : ''}${plain(block.html)}  «${block.citations.reduce((sum, citation) => sum + citation.blockIds.length, 0)} blocks»`
      )
      .join('\n\n')
  : '(no lesson)';
const words = lesson
  ? lesson.blocks
      .map((block) => plain(block.html))
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length
  : 0;
const usage = client.ledger.entries.map((entry) => ({
  model: entry.model,
  input: entry.inputTokens,
  cacheWrite: entry.cacheWrite5mTokens + entry.cacheWrite1hTokens,
  cacheRead: entry.cacheReadTokens,
  output: entry.outputTokens,
  markers: entry.markers,
  markerErrors: entry.markerErrors,
  seconds: Number((entry.durationMs / 1000).toFixed(1)),
  costUsd: Number(entry.costUsd.toFixed(5))
}));
const summary = {
  site,
  lesson: key,
  writer: client.modelFor('writer'),
  words,
  blocks: lesson?.blocks.length ?? 0,
  uncitedParagraphs: lesson?.uncitedParagraphs ?? null,
  gaps: written.gaps,
  issues: written.issues,
  seconds: Math.round((Date.now() - startedAt) / 1000),
  usage
};
console.log(`# ${lesson?.title ?? key}\n\n${text}\n`);
console.log(JSON.stringify(summary, null, 1));
const out = option('out', null);
if (out) writeFileSync(out, JSON.stringify({ summary, text, raw }, null, 1));
