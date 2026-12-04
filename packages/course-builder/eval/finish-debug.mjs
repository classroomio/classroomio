/**
 * Replays the finish stage of a saved written course and logs every repair request with its answer, to see what the
 * repair model does with flagged passages. Spends real tokens: needs ANTHROPIC_API_KEY. Writes nothing to eval-data.
 * Reads what the variant lacks from build-<base> (`--base=<name>`, default `spec`), then build, as build-site.mjs does.
 * Run: node eval/finish-debug.mjs --site=<domain> --variant=<name> [--base=spec] [--course=1] [--out=<file>]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { finishStage, RoutedClient } from '../dist/index.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const site = option('site', null);
const variant = option('variant', null);
const base = option('base', 'spec');
const courseNumber = Number(option('course', 1));
const dirs = [`build-${variant}`, `build-${base}`, 'build'].map((name) => join(ROOT, 'eval-data', site, name));
const read = (name) => {
  const path = dirs.map((dir) => join(dir, name)).find((candidate) => existsSync(candidate));
  if (!path) throw new Error(`${name} is missing for ${site}`);

  return JSON.parse(name.endsWith('.gz') ? gunzipSync(readFileSync(path)) : readFileSync(path, 'utf8'));
};

const { plans } = read('plan.json');
const chosen = plans[courseNumber - 1];
const prepared = read('prepared.json.gz');
const { glossary } = read('understanding.json.gz');
const client = new RoutedClient({
  apiKey: process.env.ANTHROPIC_API_KEY,
  budget: { limitUsd: 1, spentUsd: 0 }
});
const repairs = [];
const caller = {
  cited: async (request) => {
    const answer = await client.cited(request);
    if (request.role === 'repair')
      repairs.push({
        asked: request.content.filter((part) => part.type === 'text').at(-1).text,
        answer: answer.map((part) => part.text + (part.citations.length ? `⟦${part.citations.length}⟧` : '')).join('')
      });

    return answer;
  },
  structured: (request) => client.structured(request)
};
const finished = await finishStage(caller, {
  plan: chosen,
  corpus: prepared.corpus,
  glossary,
  fetchedAt: new Date().toISOString(),
  written: read(`written-${courseNumber}.json`),
  otherCourseTitles: plans.filter((entry) => entry !== chosen).map((entry) => entry.title)
});
const summary = {
  valid: finished.valid,
  check: finished.check,
  repaired: finished.repair.repaired,
  removed: finished.repair.removed.map((entry) => ({ target: entry.target, what: entry.what })),
  failures: finished.repair.failures,
  byRole: client.ledger.byRole(),
  costUsd: Number(client.ledger.totalCostUsd.toFixed(4))
};
console.log(JSON.stringify(summary, null, 1));
for (const [index, repair] of repairs.entries())
  console.log(`\n################ repair ${index + 1}\n--- asked\n${repair.asked}\n--- answer\n${repair.answer}`);
const out = option('out', null);
if (out) writeFileSync(out, JSON.stringify({ summary, repairs, finished }, null, 1));
