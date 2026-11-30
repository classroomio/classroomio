/**
 * Measures the conformance role's verdicts against the pinned Opus judge: asks Opus the same question about the same
 * lessons and taught items, and compares the answers. Reads a course written by write-gold.mjs from a plan with
 * lesson specs (its `written.conformance` and `plan`). Spends real tokens: needs ANTHROPIC_API_KEY.
 * Writes eval-data/energis/<in>-judged.json. Progress every 30 s.
 * `--shifted` is the negative control: both models check each lesson against the next lesson's items, which it should
 * mostly not state, and the result goes to <in>-shifted.json.
 * Run: node eval/conformance-judge.mjs --in=written-course-spec [--shifted]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { RoutedClient, statedItems } from '../dist/index.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const DATA = join(ROOT, 'eval-data', 'energis');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const inName = option('in', 'written-course-spec');
const JUDGE = { model: 'claude-opus-5-5', effort: 'medium' };
const CONCURRENCY = 8;

if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const { written, plan } = JSON.parse(readFileSync(join(DATA, `${inName}.json`), 'utf8'));
const specs = new Map(plan.sections.flatMap((section) => section.lessons.map((lesson) => [lesson.key, lesson.spec])));
const lessons = new Map(
  written.course.sections.flatMap((section) => section.lessons.map((lesson) => [lesson.key, lesson]))
);
const shifted = argv.includes('--shifted');
const checked = written.conformance.lessons.filter(
  (entry) => lessons.has(entry.lessonKey) && specs.get(entry.lessonKey)
);
const keys = checked.map((entry) => entry.lessonKey);
if (shifted && new Set(keys).size < 2)
  throw new Error('--shifted needs at least two lessons with a saved verdict and a spec');
const itemsFor = (lessonKey) =>
  specs.get(shifted ? keys[(keys.indexOf(lessonKey) + 1) % keys.length] : lessonKey).teaches;
const cheap = checked;
const cheapClient = new RoutedClient({ apiKey: process.env.ANTHROPIC_API_KEY });

const client = new RoutedClient({
  apiKey: process.env.ANTHROPIC_API_KEY,
  roleModels: { conformance: JUDGE }
});
const startedAt = Date.now();
let done = 0;
const timer = setInterval(() => {
  console.log(
    `[progress ${Math.round((Date.now() - startedAt) / 1000)}s] ${done}/${cheap.length} lessons, $${client.ledger.totalCostUsd.toFixed(3)}`
  );
}, 30_000);

const queue = [...cheap];
const judged = [];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const lesson = { ...lessons.get(entry.lessonKey), uncitedParagraphs: 0 };
      const items = itemsFor(entry.lessonKey);
      const [cheapVerdicts, opus] = await Promise.all([
        shifted ? statedItems(cheapClient, lesson, items).then((answer) => answer.stated) : entry.stated,
        statedItems(client, lesson, items).then((answer) => answer.stated)
      ]);
      judged.push({ lessonKey: entry.lessonKey, cheap: cheapVerdicts, opus });
      done += 1;
    }
  })
);
clearInterval(timer);

const pairs = judged.flatMap((entry) =>
  Object.keys(entry.cheap).map((id) => ({
    lessonKey: entry.lessonKey,
    id,
    cheap: entry.cheap[id],
    opus: entry.opus[id]
  }))
);
const share = (count) => Number((count / pairs.length).toFixed(3));
const confusion = {};
for (const pair of pairs) confusion[`${pair.cheap}/${pair.opus}`] = (confusion[`${pair.cheap}/${pair.opus}`] ?? 0) + 1;

const summary = {
  lessons: judged.length,
  items: pairs.length,
  exactAgreement: share(pairs.filter((pair) => pair.cheap === pair.opus).length),
  fullyStatedAgreement: share(pairs.filter((pair) => (pair.cheap === 'yes') === (pair.opus === 'yes')).length),
  cheapYesOpusNo: share(pairs.filter((pair) => pair.cheap === 'yes' && pair.opus === 'no').length),
  cheapNoOpusYes: share(pairs.filter((pair) => pair.cheap === 'no' && pair.opus === 'yes').length),
  confusion,
  judgeCostUsd: Number(client.ledger.totalCostUsd.toFixed(4)),
  cheapCostUsd: Number(cheapClient.ledger.totalCostUsd.toFixed(4)),
  seconds: Math.round((Date.now() - startedAt) / 1000)
};
writeFileSync(
  join(DATA, `${inName}-${shifted ? 'shifted' : 'judged'}.json`),
  `${JSON.stringify({ summary, pairs }, null, 2)}\n`
);
console.log(JSON.stringify(summary, null, 2));
