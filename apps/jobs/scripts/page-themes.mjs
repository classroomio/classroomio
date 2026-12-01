/**
 * Phase 0 of course pages: designs one page theme per site with the `pageTheme` role, verifies it with the jobs worker's
 * harness on every page kind (static rules, then a headless browser, up to two repairs) and saves, per site, the theme,
 * its measured heights, the harness problems of each attempt and the cost. Output tokens are split into the stylesheet
 * (counted with the free token-count endpoint) and the rest, which is thinking. Spends real tokens: needs
 * ANTHROPIC_API_KEY. Every site's requests share one budget, `--cap` less what earlier runs spent (kept in the course
 * builder's eval-data/page-shells/spend.json), so sites running at once cannot pass it together; a site's spend is
 * recorded even when it fails. Lives in the jobs app, which depends on the harness, core and the course builder.
 * Run from apps/jobs: npx tsx scripts/page-themes.mjs --variant=haiku-low [--model=claude-haiku-5-5] [--effort=low]
 *   [--max-tokens=16000] [--sites=a.com,b.com] [--cap=2] [--concurrency=3]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { designPageTheme, PAGE_THEME_SYSTEM, pageThemeBrief } from '@cio/core/services/course-builder/html-pages';
import { extractWebsiteBrand } from '@cio/core/services/onboarding/website-context';
import { RoutedClient } from '@cio/course-builder';
import { chromium } from 'playwright-core';

import { verifyPageTheme } from '../src/services/course-builder/page-harness.ts';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'packages', 'course-builder');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const variant = option('variant', null);
const model = option('model', 'claude-haiku-5-5');
const effort = option('effort', 'low');
const maxTokens = Number(option('max-tokens', 16_000));
const capUsd = Number(option('cap', 2));
const concurrency = Number(option('concurrency', 3));
const SITES = ['autonotes.ai', 'energis.cloud', 'okayo.fr', 'rakenapp.com', 'savia.school', 'tapeprotools.com'];
const sites = option('sites', SITES.join(',')).split(',');
if (!variant) throw new Error('--variant is required');
if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

/** The onboarding colour presets, for a site whose head names no theme colour: an organisation always has one. */
const PRESETS = ['#1447e6', '#ec003f', '#5ea500', '#f54900', '#9810fa'];

const spendPath = join(ROOT, 'eval-data', 'page-shells', 'spend.json');
mkdirSync(join(ROOT, 'eval-data', 'page-shells'), { recursive: true });
const spend = existsSync(spendPath) ? JSON.parse(readFileSync(spendPath, 'utf8')) : { totalUsd: 0, runs: [] };
const saveSpend = () => writeFileSync(spendPath, `${JSON.stringify(spend, null, 2)}\n`);

/** One budget for every site of the run: what is spent and held across their clients, against the cap. */
const limitUsd = Math.max(0, capUsd - spend.totalUsd);
let runSpentUsd = 0;
let reservedUsd = 0;
let held = 0;
const reservations = {
  async reserve(amountUsd) {
    if (runSpentUsd >= limitUsd) return 'spent';
    if (held > 0 && runSpentUsd + reservedUsd + amountUsd > limitUsd) return 'wait';
    reservedUsd += amountUsd;
    held += 1;
    return 'reserved';
  },
  async settle(reserved, costUsd) {
    reservedUsd -= reserved;
    held -= 1;
    runSpentUsd += costUsd;
  }
};

const clip = (text, length) => (text.length <= length ? text : `${text.slice(0, length - 1).trimEnd()}…`);

async function brandTokens(site) {
  const plan = JSON.parse(readFileSync(join(ROOT, 'eval-data', site, 'build', 'plan.json'), 'utf8'));
  const brand = await extractWebsiteBrand(`https://${site}`).catch(() => null);
  const hash = [...site].reduce((sum, character) => sum + character.charCodeAt(0), 0);

  return {
    tokens: {
      accent: brand?.detectedColour ?? PRESETS[hash % PRESETS.length],
      productName: clip(brand?.productName ?? site, 80),
      summary: clip(plan.plans[0].description ?? plan.courseList.courses[0].why, 200)
    },
    accentSource: brand?.detectedColour ? 'detected' : 'preset'
  };
}

/** The tokens a text takes in the model's answer, from the free token-count endpoint (the text alone, less an empty turn). */
async function answerTokens(text) {
  const count = async (content) => {
    const response = await fetch('https://api.anthropic.com/v1/messages/count_tokens', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({ model, messages: [{ role: 'user', content }] })
    });
    if (!response.ok) throw new Error(`count_tokens ${response.status}`);

    return (await response.json()).input_tokens;
  };

  return (await count(JSON.stringify({ css: text }))) - (await count('.'));
}

const browser = await chromium.launch({ headless: true });
const openContext = async (run) => {
  const context = await browser.newContext();
  context.setDefaultTimeout(10_000);
  try {
    return await run(context);
  } finally {
    await context.close();
  }
};

async function runSite(site) {
  const out = join(ROOT, 'eval-data', site, `page-theme-${variant}`);
  mkdirSync(out, { recursive: true });
  const { tokens, accentSource } = await brandTokens(site);
  const client = new RoutedClient({
    apiKey: process.env.ANTHROPIC_API_KEY,
    roleModels: { pageTheme: { model, effort, maxTokens } },
    budget: { limitUsd, reservations }
  });
  try {
    return await designSite(site, out, tokens, accentSource, client);
  } finally {
    spend.totalUsd += client.ledger.totalCostUsd;
    spend.runs.push({ site, variant, costUsd: client.ledger.totalCostUsd });
    saveSpend();
  }
}

async function designSite(site, out, tokens, accentSource, client) {
  const answers = [];
  const recording = {
    structured: async (request) => {
      const answer = await client.structured(request);
      answers.push(answer?.css ?? '');
      return answer;
    },
    modelFor: (role) => client.modelFor(role)
  };
  const startedAt = Date.now();
  const verify = async (css, signal) => {
    const verifyStart = Date.now();
    const report = await verifyPageTheme(openContext, css, signal);
    console.log(
      `${site}: harness ${report.ok ? 'passed' : `failed (${report.problems.length})`} in ${Date.now() - verifyStart} ms`
    );
    return report;
  };
  const designed = await designPageTheme(recording, tokens, verify);
  const entries = client.ledger.entries;
  const costUsd = client.ledger.totalCostUsd;
  const cssTokens = await Promise.all(answers.map((css) => answerTokens(css).catch(() => null)));

  const summary = {
    site,
    variant,
    model,
    effort,
    maxTokens,
    tokens,
    accentSource,
    brief: pageThemeBrief(tokens),
    systemChars: PAGE_THEME_SYSTEM.length,
    passed: Boolean(designed.theme),
    requests: entries.length,
    attempts: designed.attempts,
    error: designed.error,
    usage: entries.map((entry, index) => ({
      input: entry.inputTokens,
      cacheRead: entry.cacheReadTokens,
      cacheWrite: entry.cacheWrite5mTokens + entry.cacheWrite1hTokens,
      output: entry.outputTokens,
      stylesheet: cssTokens[index] ?? null,
      thinking: cssTokens[index] == null ? null : Math.max(0, entry.outputTokens - cssTokens[index]),
      costUsd: Number(entry.costUsd.toFixed(5)),
      seconds: Math.round(entry.durationMs / 1000)
    })),
    themeBytes: designed.last ? Buffer.byteLength(designed.last) : null,
    seconds: Math.round((Date.now() - startedAt) / 1000),
    costUsd: Number(costUsd.toFixed(5))
  };
  if (designed.last) writeFileSync(join(out, 'last.css'), designed.last);
  if (designed.theme) {
    writeFileSync(join(out, 'theme.css'), designed.theme.css);
    writeFileSync(join(out, 'heights.json'), JSON.stringify(designed.theme.heights));
  }
  writeFileSync(join(out, 'report.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(
    JSON.stringify({
      site,
      passed: summary.passed,
      requests: summary.requests,
      costUsd: summary.costUsd,
      seconds: summary.seconds,
      error: summary.error
    })
  );

  return summary;
}

const queue = [...sites];
const results = [];
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    for (let site = queue.shift(); site; site = queue.shift()) {
      if (runSpentUsd >= limitUsd) {
        console.log(
          `${site}: skipped, the run spent ${runSpentUsd.toFixed(4)} of the ${limitUsd.toFixed(4)} left under the cap`
        );
        continue;
      }
      results.push(
        await runSite(site).catch((error) => {
          console.log(`${site}: ${error.stack}`);
          return { site, passed: false, error: error.message };
        })
      );
    }
  })
);
await browser.close();
const passed = results.filter((result) => result.passed).length;
const costs = results.map((result) => result.costUsd ?? 0);
console.log(
  JSON.stringify({
    variant,
    passed: `${passed}/${results.length}`,
    meanCostUsd: Number((costs.reduce((sum, cost) => sum + cost, 0) / Math.max(1, costs.length)).toFixed(5)),
    maxCostUsd: Math.max(...costs),
    totalSpendUsd: Number(spend.totalUsd.toFixed(4))
  })
);
