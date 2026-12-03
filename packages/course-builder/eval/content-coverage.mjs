/**
 * Judges gold coverage from what each planned lesson will teach, not only its title: every lesson is shown with the
 * procedures and key facts (from the page cards) of the blocks its sources cover. The title-only judge in
 * coverage-judge.mjs undercounts plans with fewer, broader lessons. Pinned to the same model and effort as that judge.
 * Spends real tokens (about $0.10–0.15 a plan): needs ANTHROPIC_API_KEY. Writes eval-data/energis/content-coverage.json,
 * merging with earlier rows. Progress every 30 s.
 * Run: node eval/content-coverage.mjs plan-result-a.json plan-result-b.json …
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as z from 'zod/v4';

import { buildCorpus, RoutedClient, scoreCoverage, teachablePages } from '../dist/index.js';

import { COVERAGE_JUDGE } from './coverage-judge.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const DATA = join(ROOT, 'eval-data', 'energis');
const files = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

const MAX_FACT_CHARS = 160;

const knowledgeBase = JSON.parse(readFileSync(join(DATA, 'knowledge-base.json'), 'utf8'));
const pages = teachablePages(
  buildCorpus(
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
  )
);
const pagesById = new Map(pages.map((page) => [page.pageId, page]));
const cards = new Map(JSON.parse(readFileSync(join(DATA, 'cards.json'), 'utf8')).map((card) => [card.pageId, card]));
const gold = JSON.parse(readFileSync(join(DATA, 'gold-course.json'), 'utf8'));

function blockIdsOf(page, source) {
  const from = source.fromBlockId ? page.blocks.findIndex((block) => block.id === source.fromBlockId) : 0;
  const to = source.toBlockId
    ? page.blocks.findIndex((block) => block.id === source.toBlockId)
    : page.blocks.length - 1;

  return new Set(page.blocks.slice(Math.max(from, 0), (to < 0 ? page.blocks.length - 1 : to) + 1).map((b) => b.id));
}

function lessonContents(lesson) {
  const procedures = [];
  const facts = [];
  for (const source of lesson.sources) {
    const page = pagesById.get(source.pageId);
    const card = cards.get(source.pageId);
    if (!page || !card) continue;

    const inRange = blockIdsOf(page, source);
    const covered = (blockIds) => blockIds.some((id) => inRange.has(id));
    procedures.push(...card.procedures.filter((procedure) => covered(procedure.blockIds)).map((p) => p.title));
    facts.push(
      ...card.keyFacts.filter((fact) => covered(fact.blockIds)).map((fact) => fact.fact.slice(0, MAX_FACT_CHARS))
    );
  }

  return { procedures, facts };
}

function renderPlan(plans) {
  return plans
    .map((plan) => {
      const sections = plan.sections.map((section) => {
        const lessons = section.lessons.map((lesson) => {
          const { procedures, facts } = lessonContents(lesson);
          const lines = [`      - ${lesson.title}`];
          if (procedures.length) lines.push(`        Procedures: ${procedures.join('; ')}`);
          if (facts.length) lines.push(`        Facts: ${facts.join(' | ')}`);

          return lines.join('\n');
        });

        return `  - ${section.title}\n${lessons.join('\n')}`;
      });

      return `Course: ${plan.title}\n${sections.join('\n')}`;
    })
    .join('\n\n');
}

function renderGold() {
  return gold.sections
    .map(
      (section) => `${section.number}. ${section.title}\n${section.lessons.map((l) => `    - ${l.title}`).join('\n')}`
    )
    .join('\n');
}

const JUDGE_SYSTEM = [
  'You compare two course outlines for the same software product.',
  'The gold outline was written by the company. The candidate outline was generated from the company’s documentation.',
  'Each candidate lesson lists the procedures and facts it will teach, taken from the pages it is written from: judge',
  'what a lesson teaches from those contents as well as its title. A topic taught inside a broader lesson counts.',
  'For each gold section, decide whether the candidate teaches the same topic:',
  '- covered: the candidate teaches the substance of the topic, at similar depth, in one place or across lessons.',
  '- partial: only part of the topic is taught, or it is only mentioned.',
  '- missing: nothing in the candidate teaches it.',
  '- unknown: the outline gives too little to tell.',
  'Judge by meaning, not wording. Answer for every gold section, in gold order.'
].join('\n');

const ZJudgement = z.object({
  sections: z.array(
    z.object({
      goldNumber: z.number().int(),
      verdict: z.enum(['covered', 'partial', 'missing', 'unknown']),
      matchedCandidateSections: z.array(z.string()).describe('As "course title > section title"'),
      reason: z.string()
    })
  )
});

const startedAt = Date.now();
let done = 0;
const timer = setInterval(
  () => console.log(`[progress ${Math.round((Date.now() - startedAt) / 1000)}s] ${done}/${files.length} judged`),
  30_000
);

const rows = await Promise.all(
  files.map(async (name) => {
    const { plans, summary } = JSON.parse(readFileSync(join(DATA, name), 'utf8'));
    const client = new RoutedClient({
      apiKey: process.env.ANTHROPIC_API_KEY,
      roleModels: { checker: COVERAGE_JUDGE }
    });
    const judgement = await client.structured({
      role: 'checker',
      system: JUDGE_SYSTEM,
      content: [
        {
          type: 'text',
          text: `<gold_outline title="${gold.title}">\n${renderGold()}\n</gold_outline>\n\n<candidate_outline>\n${renderPlan(plans)}\n</candidate_outline>`
        }
      ],
      schema: ZJudgement,
      maxTokens: 16_000
    });
    const result = scoreCoverage(gold, judgement);
    done += 1;

    return {
      file: name,
      planner: summary.planner,
      titleScore: summary.goldCoverage,
      contentScore: result.score,
      verdicts: { covered: result.covered, partial: result.partial, missing: result.missing },
      notCovered: judgement.sections
        .filter((section) => section.verdict !== 'covered')
        .map((section) => `${section.goldNumber} ${section.verdict}: ${section.reason}`),
      costUsd: client.ledger.totalCostUsd
    };
  })
);
clearInterval(timer);

const outPath = join(DATA, 'content-coverage.json');
const earlier = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')).rows : [];
const merged = [...earlier.filter((row) => !files.includes(row.file)), ...rows];
writeFileSync(outPath, `${JSON.stringify({ judge: COVERAGE_JUDGE, rows: merged }, null, 2)}\n`);
for (const row of rows)
  console.log(`${row.file}: title ${row.titleScore} -> content ${row.contentScore} ${JSON.stringify(row.verdicts)}`);
console.log(`$${rows.reduce((sum, row) => sum + row.costUsd, 0).toFixed(3)} spent`);
