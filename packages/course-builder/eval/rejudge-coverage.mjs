/**
 * Re-judges the stored gold plans (eval-data/energis/plan-result*.json) with the pinned coverage judge, so plans made
 * before the judge was pinned can be compared with new ones. Spends real tokens (about $0.05 a plan): needs
 * ANTHROPIC_API_KEY. Writes eval-data/energis/rejudged.json.
 * Run: node eval/rejudge-coverage.mjs [--only=plan-result-medium-1.json,...]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { COVERAGE_JUDGE, judgeCoveragePinned } from './coverage-judge.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const DATA = join(ROOT, 'eval-data', 'energis');
const only = process.argv
  .find((arg) => arg.startsWith('--only='))
  ?.slice(7)
  .split(',');
if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const gold = JSON.parse(readFileSync(join(DATA, 'gold-course.json'), 'utf8'));
const files = readdirSync(DATA)
  .filter((name) => /^plan-result.*\.json$/.test(name))
  .filter((name) => !only || only.includes(name))
  .sort();
const startedAt = Date.now();
const timer = setInterval(() => console.log(`[progress ${Math.round((Date.now() - startedAt) / 1000)}s]`), 30_000);

const settled = await Promise.allSettled(
  files.map(async (name) => {
    const { candidate, summary } = JSON.parse(readFileSync(join(DATA, name), 'utf8'));
    const { result, costUsd } = await judgeCoveragePinned(process.env.ANTHROPIC_API_KEY, gold, candidate);

    return {
      file: name,
      planner: summary.planner,
      before: summary.goldCoverage,
      after: result.score,
      verdicts: { covered: result.covered, partial: result.partial, missing: result.missing },
      notCovered: result.judgement.sections
        .filter((section) => section.verdict !== 'covered')
        .map((section) => `${section.goldNumber} ${section.verdict}: ${section.reason}`),
      costUsd
    };
  })
);
clearInterval(timer);
const rows = settled.flatMap((outcome) => (outcome.status === 'fulfilled' ? [outcome.value] : []));
const failed = settled.flatMap((outcome, index) =>
  outcome.status === 'rejected'
    ? [{ file: files[index], reason: String(outcome.reason?.message ?? outcome.reason) }]
    : []
);

writeFileSync(join(DATA, 'rejudged.json'), `${JSON.stringify({ judge: COVERAGE_JUDGE, rows, failed }, null, 2)}\n`);
for (const row of rows) console.log(`${row.file}: ${row.before} -> ${row.after} ${JSON.stringify(row.verdicts)}`);
if (failed.length) console.log(`Failed, rerun with --only=${failed.map((entry) => entry.file).join(',')}`);
console.log(`$${rows.reduce((sum, row) => sum + row.costUsd, 0).toFixed(3)} spent`);
