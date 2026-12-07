import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import type { Corpus } from '../corpus/types';
import type { DiscoveredSource } from '../discover/discover';
import { RoutedClient } from '../llm/router';
import { BudgetExceededError, type LlmRequest } from '../llm/types';
import { UsageLedger } from '../llm/usage';
import { ENGLISH_PACKAGE_LABELS, ZLearningPackage, type PackageCourse } from '../package/schema';
import type { CoursePlan } from '../plan/sections';
import type { PageCard } from '../understand/page-card';
import { BLIND_SOLVER_SYSTEM, MATCHING_SOLVER_SYSTEM } from '../verify/answer-keys';
import { CLAIM_CHECKER_SYSTEM } from '../verify/claims';
import { lessonTarget, type StructuredCaller } from '../verify/types';
import type { SourcePage } from '../sources/types';
import { inScope, sourceScope } from '../scope/scope';
import { ConcurrencyLimiter } from '../understand/card-limiter';
import {
  affordablePlans,
  cardSource,
  understandStage,
  buildReport,
  courseCostEstimateUsd,
  coursePackage,
  finishStage,
  type BuildCaller,
  planningPages,
  planStage,
  prepareCorpus,
  PRODUCT_SITE_EXCLUDE,
  pageRungs,
  type FinishedCourse,
  type ReadSourceStage,
  writeStage
} from './stages';

const SENTENCE =
  'A work order records the job, the asset it concerns, who does it and when, so the team reads one shared plan.';

function page(host: string, id: string, title: string, repeat = 25): SourcePage {
  return {
    id,
    title,
    url: `https://${host}/${id}`,
    kind: 'page',
    summary: null,
    labels: [],
    parentId: null,
    position: null,
    order: 0,
    depth: 0,
    path: [],
    updatedAt: null,
    locale: 'en',
    content: { format: 'html', text: `<main><h1>${title}</h1><p>${Array(repeat).fill(SENTENCE).join(' ')}</p></main>` }
  };
}

function source(kind: DiscoveredSource['kind'], url: string): DiscoveredSource {
  return {
    kind,
    url,
    title: null,
    foundVia: 'site-link',
    foundAt: url,
    redirectChain: [],
    ownership: 'same-site' as DiscoveredSource['ownership'],
    evidence: 'linked-from-site',
    access: 'open',
    llmsTxtUrl: null,
    sitemapUrls: []
  };
}

function readStage(kind: DiscoveredSource['kind'], host: string, pages: SourcePage[]): ReadSourceStage {
  return {
    source: source(kind, `https://${host}/`),
    outcome: 'read',
    pages: pages.map((entry, order) => ({ ...entry, order })),
    media: {},
    completeness: { declared: pages.length, declaredBy: 'sitemap', read: pages.length, ratio: 1, status: 'complete' },
    readAt: '2026-11-20T00:00:00.000Z'
  };
}

const help = readStage('help-center', 'help.acme.com', [
  page('help.acme.com', 'work-orders', 'Work orders'),
  page('help.acme.com', 'assets', 'Assets'),
  page('help.acme.com', 'schedules', 'Schedules'),
  page('help.acme.com', 'teams', 'Teams')
]);
const product = readStage('product-site', 'acme.com', [page('acme.com', 'features', 'Features', 3)]);

describe('prepareCorpus', () => {
  it('keeps the product site in the corpus after the documentation, tagged with its rung, and also as planning text', () => {
    const prepared = prepareCorpus([product, help], 'en');

    expect(prepared.corpus.pages.map((entry) => [entry.title, entry.rung])).toEqual([
      ['Work orders', 1],
      ['Assets', 1],
      ['Schedules', 1],
      ['Teams', 1],
      ['Features', 2]
    ]);
    expect(prepared.productPages).toEqual([
      { pageId: 'https://acme.com/features', title: 'Features', text: expect.stringContaining('work order') }
    ]);
    expect(prepared.gate).toMatchObject({ passed: true, teachablePages: 5, reason: 'thin-material' });
    expect(prepared.gate.rungs[1].pages).toBe(4);
    expect(prepared.gate.rungs[2].pages).toBe(1);
  });

  it('keeps pricing as reference only and drops contact pages from a product site', () => {
    const site = readStage('product-site', 'acme.com', [
      page('acme.com', 'features', 'Features', 8),
      { ...page('acme.com', 'pricing', 'Pricing', 8), url: 'https://acme.com/pricing' },
      { ...page('acme.com', 'contact', 'Contact us', 8), url: 'https://acme.com/contact' }
    ]);

    const prepared = prepareCorpus([site], 'en');
    const reasons = Object.fromEntries(prepared.corpus.pages.map((entry) => [entry.title, entry.excluded]));

    expect(reasons).toEqual({ Features: null, Pricing: 'pricing', 'Contact us': 'legal-or-company' });
    expect(prepared.corpus.pages.find((entry) => entry.title === 'Pricing')?.referenceOnly).toBe(true);
    expect(prepared.productPages.map((entry) => entry.title)).toEqual(['Features', 'Pricing']);
  });

  it('passes on product pages alone and scores each rung, so a site without documentation still builds', () => {
    const site = readStage('product-site', 'acme.com', [
      page('acme.com', 'features', 'Features', 12),
      page('acme.com', 'how-it-works', 'How it works', 12)
    ]);

    const { gate } = prepareCorpus([site], 'en');

    expect(gate.passed).toBe(true);
    expect(gate.lastResort).toBeNull();
    expect(gate.rungs[1]).toEqual({ pages: 0, words: 0 });
    expect(gate.rungs[2].pages).toBe(2);
  });

  it('puts a page read by two sources on the better rung, whatever order the sources come in', () => {
    const shared = page('acme.com', 'guide', 'Guide');
    const site = readStage('product-site', 'acme.com', [shared]);
    const docs = readStage('docs', 'acme.com', [shared]);

    expect(pageRungs([docs, site]).get('guide')).toBe(1);
    expect(pageRungs([site, docs]).get('guide')).toBe(1);
    expect(prepareCorpus([site, docs], 'en').corpus.pages.find((entry) => !entry.excluded)?.rung).toBe(1);
  });

  it('keeps reading order source by source, so a second source never interleaves with the first', () => {
    const docs = readStage('docs', 'docs.acme.com', [
      page('docs.acme.com', 'api', 'API keys'),
      page('docs.acme.com', 'webhooks', 'Webhooks')
    ]);
    const prepared = prepareCorpus([help, docs], 'en');

    expect(prepared.corpus.pages.map((entry) => entry.title)).toEqual([
      'Work orders',
      'Assets',
      'Schedules',
      'Teams',
      'API keys',
      'Webhooks'
    ]);
  });

  it('stops at the gate, for the last resort, when the only material is a page of a few words', () => {
    const prepared = prepareCorpus([product], 'en');

    expect(prepared.gate).toMatchObject({ passed: false, reason: 'too-few-words', lastResort: 'empty' });
  });
});

describe('product site reading', () => {
  it('skips the paths the corpus never teaches, so its small page budget goes to product pages', () => {
    const scope = sourceScope('https://www.acme.com/', { exclude: PRODUCT_SITE_EXCLUDE });

    expect(inScope('https://www.acme.com/blog/5-tips', scope)).toBe(false);
    expect(inScope('https://www.acme.com/blog', scope)).toBe(false);
    expect(inScope('https://www.acme.com/en/careers/engineer', scope)).toBe(false);
    expect(inScope('https://www.acme.com/legal/privacy', scope)).toBe(false);
    expect(inScope('https://www.acme.com/features/scheduling', scope)).toBe(true);
    expect(inScope('https://www.acme.com/blogging-tools', scope)).toBe(true);
    expect(inScope('https://www.acme.com/careers?ref=nav', scope)).toBe(false);
    expect(inScope('https://www.acme.com/privacy', scope)).toBe(false);
  });
});

describe('build report and package', () => {
  it('records held and skipped candidates and makes a valid one-course package', () => {
    const prepared = prepareCorpus([product, help], 'en');
    const course: PackageCourse = {
      key: 'c1',
      title: 'Work orders',
      description: 'Plan and close work orders.',
      audience: 'Maintenance planners',
      outcomes: ['Create a work order'],
      sections: [
        {
          key: 's1',
          title: 'Basics',
          lessons: [
            {
              key: 'l1',
              title: 'What a work order is',
              sourceUrls: ['https://help.acme.com/work-orders'],
              blocks: [
                {
                  type: 'text',
                  html: '<p>A work order records the job.</p>',
                  citations: [
                    {
                      pageUrl: 'https://help.acme.com/work-orders',
                      blockIds: [prepared.corpus.pages[0].blocks[1].id],
                      contentHash: prepared.corpus.pages[0].contentHash,
                      fetchedAt: '2026-11-20T00:00:00.000Z'
                    }
                  ]
                }
              ]
            }
          ],
          check: []
        }
      ],
      finalQuiz: [],
      practiceTasks: []
    };
    const finished = {
      course,
      gaps: [{ topic: 'Billing', detail: 'Not in the help centre.' }],
      removedItems: [{ kind: 'question', target: 'question:final#2', reason: 'its key could not be confirmed' }]
    } as FinishedCourse;
    const report = buildReport({
      sourceMap: {
        needsConfirmation: [source('docs', 'https://docs.acme.com/')],
        skipped: [{ url: 'https://status.acme.com/', foundVia: 'site-link', reason: 'not-documentation' as never }]
      },
      sources: [product, help],
      prepared,
      finished: [finished],
      cost: { totalUsd: 1.2, byRole: { writer: 1.2 } },
      timings: { totalSeconds: 60, byStage: { write: 60 } }
    });

    expect(report.held).toEqual([{ url: 'https://docs.acme.com/', reason: 'needs-confirmation' }]);
    expect(report.skipped).toEqual([{ url: 'https://status.acme.com/', reason: 'not-documentation' }]);
    expect(report.sources.map((entry) => entry.kind)).toEqual(['product-site', 'help-center']);
    expect(report.gaps).toEqual(finished.gaps);
    expect(
      ZLearningPackage.safeParse(coursePackage(course, report, 'en', ENGLISH_PACKAGE_LABELS)).error?.issues
    ).toBeUndefined();
  });
});

describe('budget', () => {
  it('sends no request once earlier stages and this client have spent the limit', async () => {
    const ledger = new UsageLedger();
    ledger.add(
      'writer',
      'claude-sonnet-5-5',
      { inputTokens: 1_000_000, outputTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0 },
      1
    );
    const client = new RoutedClient({ apiKey: 'unused', ledger, budget: { limitUsd: 5, spentUsd: 4 } });

    expect(client.spentUsd).toBeGreaterThanOrEqual(5);
    await expect(client.cited({ role: 'writer', system: 'x', content: [] })).rejects.toBeInstanceOf(
      BudgetExceededError
    );
  });
});

describe('affordablePlans', () => {
  const planWith = (title: string) => ({ title, sections: [] }) as unknown as CoursePlan;
  const costs: Record<string, number> = { first: 4, big: 6, small: 2, only: 5 };
  const costOf = (plan: CoursePlan) => costs[plan.title];

  it('keeps the courses the remaining budget can finish, in plan order, and sets aside the rest', () => {
    const { kept, dropped } = affordablePlans([planWith('first'), planWith('big'), planWith('small')], 7, costOf);

    expect(kept.map((plan) => plan.title)).toEqual(['first', 'small']);
    expect(dropped.map((plan) => plan.title)).toEqual(['big']);
  });

  it('always keeps the first course', () => {
    expect(affordablePlans([planWith('only')], 0, costOf).kept).toHaveLength(1);
  });
});

describe('courseCostEstimateUsd', () => {
  it('prices each section and every 10,000 characters of source the writer is sent, with the margin', () => {
    const text = 'x'.repeat(5_000);
    const page = {
      pageId: 'p1',
      url: 'https://acme.com/p1',
      title: 'Page',
      contentHash: 'h',
      wordCount: 1_000,
      blocks: [
        { id: 'b1', kind: 'paragraph', text },
        { id: 'b2', kind: 'paragraph', text }
      ]
    };
    const plan = {
      title: 'Course',
      course: { key: 'c1', pageIds: ['p1'], audience: 'Administrator' },
      outcomes: [],
      sections: [
        {
          key: 's1',
          title: 'Section',
          lessons: [{ key: 'l1', title: 'Lesson', sources: [{ pageId: 'p1' }] }]
        }
      ]
    } as unknown as CoursePlan;

    const estimate = courseCostEstimateUsd(plan, { locale: 'en', pages: [page], excluded: {} } as unknown as Corpus);

    expect(estimate).toBeCloseTo((0.015 + 0.0056) * 1.8, 6);
  });
});

describe('finishStage', () => {
  it('checks, repairs and merges without a model request when there is nothing to check', async () => {
    const roles: string[] = [];
    const caller = {
      structured: async (request: { role: string }) => {
        roles.push(request.role);
        throw new Error('unexpected request');
      },
      cited: async () => {
        throw new Error('unexpected request');
      }
    } as unknown as BuildCaller;
    const course = {
      key: 'c1',
      title: 'Course',
      description: 'About the course.',
      audience: 'Administrator',
      outcomes: ['Use it'],
      sections: [],
      finalQuiz: [],
      practiceTasks: []
    } as unknown as PackageCourse;

    const finished = await finishStage(caller, {
      plan: { title: 'Course', course: { pageIds: [], audience: 'Administrator' }, outcomes: ['Use it'], sections: [] },
      corpus: { locale: 'en', pages: [], excluded: {} },
      glossary: [],
      fetchedAt: '2026-11-24T00:00:00.000Z',
      written: { course, gaps: [], issues: [], stats: {} },
      otherCourseTitles: []
    } as unknown as Parameters<typeof finishStage>[1]);

    expect(roles).toEqual([]);
    expect(finished.merges).toEqual([]);
  });

  it('lists the visuals the write stage dropped, the sections it wrote none for, and those that fail again', async () => {
    const caller = {
      structured: async () => {
        throw new Error('unexpected request');
      },
      cited: async () => {
        throw new Error('unexpected request');
      }
    } as unknown as BuildCaller;
    const course = {
      key: 'c1',
      title: 'Course',
      description: 'About the course.',
      audience: 'Administrator',
      outcomes: ['Use it'],
      sections: [
        {
          key: 's1',
          title: 'Basics',
          lessons: [
            {
              key: 'l1',
              title: 'Watch it',
              sourceUrls: ['https://help.acme.com/work-orders'],
              blocks: [
                {
                  type: 'video',
                  provider: 'youtube',
                  url: 'https://www.youtube.com/watch?v=abc',
                  title: 'Work orders',
                  citation: null
                }
              ]
            }
          ],
          check: []
        }
      ],
      finalQuiz: [],
      practiceTasks: []
    } as unknown as PackageCourse;
    const kit = {
      type: 'html',
      purpose: 'A page.',
      inputSchema: {},
      validate: () => [],
      by: 'page',
      check: 'figures',
      pages: { visual: () => ({}) }
    };

    const finished = await finishStage(caller, {
      plan: { title: 'Course', course: { pageIds: [], audience: 'Administrator' }, outcomes: ['Use it'], sections: [] },
      corpus: { locale: 'en', pages: [], excluded: {} },
      glossary: [],
      fetchedAt: '2026-11-24T00:00:00.000Z',
      written: {
        course,
        gaps: [],
        issues: [],
        stats: {},
        visuals: {
          visuals: [
            {
              lessonKey: 'l1',
              visual: { kind: 'parts', whole: 'Work order', parts: [{ name: 'Asset', role: 'what is fixed' }] }
            }
          ],
          dropped: [
            {
              sectionKey: 's1',
              lessonKey: 'l1',
              kind: 'rule',
              problems: ['case 1: its outcome is not in the lesson'],
              visual: {}
            },
            {
              sectionKey: 's1',
              lessonKey: null,
              kind: 'parts',
              problems: ['it names no lesson of the section'],
              visual: {}
            }
          ],
          skippedSections: [{ sectionKey: 's2', reason: 'their answer reached its output limit' }]
        }
      },
      blockCatalogue: [kit],
      otherCourseTitles: []
    } as unknown as Parameters<typeof finishStage>[1]);

    expect(finished.course.sections[0].lessons[0].blocks).toHaveLength(1);
    expect(finished.removedItems).toEqual(
      expect.arrayContaining([
        { kind: 'lesson', target: lessonTarget('l1'), reason: expect.stringMatching(/^parts visual not placed: /) },
        {
          kind: 'lesson',
          target: lessonTarget('l1'),
          reason: 'rule visual dropped: case 1: its outcome is not in the lesson'
        },
        { kind: 'section', target: 'section:s1', reason: 'parts visual dropped: it names no lesson of the section' },
        { kind: 'section', target: 'section:s2', reason: 'visuals not written: their answer reached its output limit' }
      ])
    );
  });

  it('is valid without unchecked conformance lessons, and not valid once one is left', async () => {
    const caller = {
      structured: async () => {
        throw new Error('unexpected request');
      },
      cited: async () => {
        throw new Error('unexpected request');
      }
    } as unknown as BuildCaller;
    const course = {
      key: 'c1',
      title: 'Course',
      description: 'About the course.',
      audience: 'Administrator',
      outcomes: ['Use it'],
      sections: [
        {
          key: 's1',
          title: 'Basics',
          lessons: [
            {
              key: 'l1',
              title: 'Watch it',
              sourceUrls: ['https://help.acme.com/work-orders'],
              blocks: [
                {
                  type: 'video',
                  provider: 'youtube',
                  url: 'https://www.youtube.com/watch?v=abc',
                  title: 'Work orders',
                  citation: null
                }
              ]
            }
          ],
          check: []
        }
      ],
      finalQuiz: [],
      practiceTasks: []
    } as unknown as PackageCourse;
    const finish = (conformance?: { unchecked: Array<{ lessonKey: string; reason: string }> }) =>
      finishStage(caller, {
        plan: {
          title: 'Course',
          course: { pageIds: [], audience: 'Administrator' },
          outcomes: ['Use it'],
          sections: []
        },
        corpus: { locale: 'en', pages: [], excluded: {} },
        glossary: [],
        fetchedAt: '2026-11-24T00:00:00.000Z',
        written: { course, gaps: [], issues: [], stats: {}, ...(conformance && { conformance }) },
        otherCourseTitles: []
      } as unknown as Parameters<typeof finishStage>[1]);

    const checked = await finish();
    expect(checked).toMatchObject({ valid: true, conformanceUnchecked: [] });

    const finished = await finish({
      unchecked: [{ lessonKey: 'l1', reason: 'the checker failed every attempt' }]
    });
    expect(finished.valid).toBe(false);
    expect(finished.conformanceUnchecked).toEqual([{ lessonKey: 'l1', reason: 'the checker failed every attempt' }]);
    expect(finished.removedItems).toContainEqual({
      kind: 'lesson',
      target: 'lesson:l1',
      reason: 'kept as written: the checker failed every attempt'
    });
  });

  describe('with a question to check', () => {
    const video = 'https://www.youtube.com/watch?v=abc';
    const course = {
      key: 'c1',
      title: 'Course',
      description: 'About the course.',
      audience: 'Administrator',
      outcomes: ['Use it'],
      sections: [
        {
          key: 's1',
          title: 'Basics',
          lessons: [
            {
              key: 'l1',
              title: 'Watch it',
              sourceUrls: ['https://help.acme.com/work-orders'],
              blocks: [{ type: 'video', provider: 'youtube', url: video, title: 'Work orders', citation: null }]
            }
          ],
          check: []
        }
      ],
      finalQuiz: [
        {
          type: 'single',
          prompt: 'What does a work order record?',
          points: 1,
          options: [
            { label: 'The job', correct: true },
            { label: 'The weather', correct: false },
            { label: 'The price', correct: false }
          ],
          supportBlockIds: ['b1'],
          bloom: 'remember'
        }
      ],
      practiceTasks: []
    } as unknown as PackageCourse;
    const finish = (structured: (request: LlmRequest) => unknown) =>
      finishStage(
        { structured: async (request: LlmRequest) => structured(request) } as unknown as BuildCaller,
        {
          plan: {
            title: 'Course',
            course: { pageIds: [], audience: 'Administrator' },
            outcomes: ['Use it'],
            sections: []
          },
          corpus: { locale: 'en', pages: [], excluded: {} },
          glossary: [],
          fetchedAt: '2026-11-24T00:00:00.000Z',
          written: { course, gaps: [], issues: [], stats: {} },
          otherCourseTitles: []
        } as unknown as Parameters<typeof finishStage>[1]
      );

    it('checks the in-lesson questions while it checks the course, not after', async () => {
      const events: string[] = [];
      const lessonQuestion = {
        ...course.finalQuiz[0],
        prompt: 'Which record holds the job?'
      };
      await finishStage(
        {
          structured: async (request: LlmRequest) => {
            const which = JSON.stringify(request).includes('Which record holds the job?') ? 'lesson' : 'course';
            events.push(`${which}:start`);
            await new Promise((resolve) => setTimeout(resolve, 30));
            events.push(`${which}:end`);

            return request.system === BLIND_SOLVER_SYSTEM
              ? { chosen: ['The job'], reason: 'stated' }
              : {
                  options: [
                    { label: 'The weather', alsoCorrect: false, reason: '' },
                    { label: 'The price', alsoCorrect: false, reason: '' }
                  ]
                };
          }
        } as unknown as BuildCaller,
        {
          plan: {
            title: 'Course',
            course: { pageIds: [], audience: 'Administrator' },
            outcomes: ['Use it'],
            sections: []
          },
          corpus: { locale: 'en', pages: [], excluded: {} },
          glossary: [],
          fetchedAt: '2026-11-24T00:00:00.000Z',
          written: {
            course,
            gaps: [],
            issues: [],
            stats: {},
            reinforcement: {
              questions: [
                { lessonKey: 'l1', question: lessonQuestion, why: 'A work order records the job.', factId: null }
              ],
              terms: [],
              problems: []
            }
          },
          otherCourseTitles: []
        } as unknown as Parameters<typeof finishStage>[1]
      );

      expect(events).toContain('lesson:start');
      expect(events.indexOf('lesson:start')).toBeLessThan(events.indexOf('course:end'));
    });

    it('is valid once every question is checked, and not valid while one could not be', async () => {
      const checked = await finish((request) =>
        request.system === BLIND_SOLVER_SYSTEM
          ? { chosen: ['The job'], reason: 'stated' }
          : {
              options: [
                { label: 'The weather', alsoCorrect: false, reason: '' },
                { label: 'The price', alsoCorrect: false, reason: '' }
              ]
            }
      );
      const unchecked = await finish(() => {
        throw new Error('overloaded');
      });

      expect(checked).toMatchObject({ valid: true, check: { unchecked: 0 } });
      expect(unchecked).toMatchObject({ valid: false, check: { unchecked: 1 } });
    });

    it('fails once the budget is spent', async () => {
      await expect(
        finish(() => {
          throw new BudgetExceededError('checker', 1);
        })
      ).rejects.toBeInstanceOf(BudgetExceededError);
    });

    const withLessonQuestion = (
      structured: (request: LlmRequest, which: 'lesson' | 'course') => Promise<unknown>,
      concurrency?: number
    ) =>
      finishStage(
        {
          structured: (request: LlmRequest) =>
            structured(
              request,
              /Which record holds the job\?|A work order records the job\./.test(JSON.stringify(request))
                ? 'lesson'
                : 'course'
            )
        } as unknown as BuildCaller,
        {
          plan: {
            title: 'Course',
            course: { pageIds: [], audience: 'Administrator' },
            outcomes: ['Use it'],
            sections: []
          },
          corpus: { locale: 'en', pages: [], excluded: {} },
          glossary: [],
          fetchedAt: '2026-11-24T00:00:00.000Z',
          written: {
            course,
            gaps: [],
            issues: [],
            stats: {},
            reinforcement: {
              questions: [
                {
                  lessonKey: 'l1',
                  question: { ...course.finalQuiz[0], prompt: 'Which record holds the job?' },
                  why: 'A work order records the job.',
                  factId: null
                }
              ],
              terms: [],
              problems: []
            }
          },
          otherCourseTitles: [],
          concurrency
        } as unknown as Parameters<typeof finishStage>[1]
      );
    const answer = (request: LlmRequest) => {
      const numbered = (heading: string) => JSON.stringify(request).split(heading)[1].split('\\n\\n')[0].split('\\n');
      if (request.system === BLIND_SOLVER_SYSTEM) return { chosen: ['The job'], reason: 'stated' };
      if (request.system === CLAIM_CHECKER_SYSTEM)
        return {
          verdicts: numbered('LESSON CLAIMS:\\n').map((_, index) => ({
            claimIndex: index + 1,
            verdict: 'supported',
            sourceBlockIds: [],
            reason: ''
          }))
        };
      if (request.system === MATCHING_SOLVER_SYSTEM)
        return {
          matches: numbered('TERMS:\\n').map((_, index) => ({ term: index + 1, meaning: index + 1, reason: '' }))
        };

      return {
        options: [
          { label: 'The weather', alsoCorrect: false, reason: '' },
          { label: 'The price', alsoCorrect: false, reason: '' }
        ]
      };
    };

    it('stops the course check when the in-lesson check fails, and rejects only once it has stopped', async () => {
      const events: string[] = [];
      const stage = withLessonQuestion(async (request, which) => {
        if (which === 'lesson') {
          await new Promise((resolve) => setTimeout(resolve, 10));
          throw new BudgetExceededError('checker', 1);
        }

        await new Promise<void>((_, reject) =>
          request.signal?.addEventListener('abort', () => {
            setTimeout(() => {
              events.push('course stopped');
              reject(request.signal?.reason);
            }, 20);
          })
        );
      });

      await expect(stage).rejects.toBeInstanceOf(BudgetExceededError);
      expect(events.length).toBeGreaterThan(0);
    });

    it('shares one limit between the course check and the in-lesson check', async () => {
      const inFlight = new Set<string>();
      let overlapped = false;
      const finished = await withLessonQuestion(async (request, which) => {
        inFlight.add(which);
        overlapped ||= inFlight.size > 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight.delete(which);

        return answer(request);
      }, 1);

      expect(finished.check.unchecked).toBe(0);
      expect(overlapped).toBe(false);
    });

    it('leaves out a matching game whose building throws, and finishes the course', async () => {
      const practice = {
        type: 'html',
        purpose: 'Practice.',
        inputSchema: {},
        validate: () => [],
        by: 'page',
        check: 'figures',
        pages: {
          practice: () => {
            throw new Error('bad round');
          }
        }
      };
      const finished = await finishStage(
        { structured: async (request: LlmRequest) => answer(request) } as unknown as BuildCaller,
        {
          plan: {
            title: 'Course',
            course: { pageIds: [], audience: 'Administrator' },
            outcomes: ['Use it'],
            sections: []
          },
          corpus: { locale: 'en', pages: [], excluded: {} },
          glossary: [],
          fetchedAt: '2026-11-24T00:00:00.000Z',
          written: {
            course,
            gaps: [],
            issues: [],
            stats: {},
            reinforcement: {
              questions: [],
              terms: [
                ['Asset', 'A machine that is maintained.'],
                ['Checklist', 'The tasks of one job.'],
                ['Technician', 'Who does the job.']
              ].map(([term, meaning]) => ({ lessonKey: 'l1', term, meaning, supportBlockIds: ['b1'] })),
              problems: []
            }
          },
          blockCatalogue: [practice],
          otherCourseTitles: []
        } as unknown as Parameters<typeof finishStage>[1]
      );

      expect(finished.removedItems).toContainEqual({
        kind: 'section',
        target: 'course:c1',
        reason: 'matching game not placed: building it failed: bad round'
      });
    });
  });
});

function cardFor(pageId: string, type: PageCard['type']): PageCard {
  return {
    pageId,
    type,
    audience: [],
    level: 'beginner',
    summary: 'About the page.',
    keyFacts: [],
    procedures: [],
    names: [],
    prerequisites: [],
    freshness: { looksObsolete: false, clues: [] },
    media: { screenshots: 0, videos: 0 },
    parts: 1,
    dropped: { facts: 0, procedures: 0, names: 0 }
  };
}

describe('planning pages', () => {
  const docsRead = readStage('help-center', 'help.acme.com', [
    page('help.acme.com', 'work-orders', 'Work orders', 40),
    page('help.acme.com', 'assets', 'Assets', 40)
  ]);
  const siteRead = readStage('product-site', 'acme.com', [
    page('acme.com', 'features', 'Features', 12),
    page('acme.com', 'claims', 'Why Acme', 12),
    page('acme.com', 'guide', 'A guide to inspections', 12)
  ]);
  const siteCards = [cardFor('features', 'explainer'), cardFor('claims', 'promotional'), cardFor('guide', 'article')];
  const docsCards = [cardFor('work-orders', 'how-to'), cardFor('assets', 'how-to'), cardFor('start', 'overview')];
  const cardsById = (cards: PageCard[]) => new Map(cards.map((card) => [card.pageId, card]));

  it('teaches from product pages when there is no documentation, and keeps promotional ones as reference', () => {
    const chosen = planningPages(prepareCorpus([siteRead], 'en'), cardsById(siteCards));

    expect(chosen.pages.map((entry) => entry.title)).toEqual(['Features', 'A guide to inspections']);
    expect(chosen.reference.map((entry) => entry.title)).toEqual(['Why Acme']);
    expect(chosen.material).toBe('product-pages');
  });

  it('plans a short documentation page with plenty of product pages as product-page material', () => {
    const stub = readStage('help-center', 'help.acme.com', [page('help.acme.com', 'start', 'Start', 3)]);
    const chosen = planningPages(prepareCorpus([siteRead, stub], 'en'), cardsById([...siteCards, ...docsCards]));

    expect(chosen.pages.map((entry) => entry.title)).toContain('Features');
    expect(chosen.material).toBe('product-pages');
  });

  it('lets sufficient documentation supersede product pages, but keeps the site’s articles for topic courses', () => {
    const chosen = planningPages(prepareCorpus([siteRead, docsRead], 'en'), cardsById([...siteCards, ...docsCards]));

    expect(chosen.pages.map((entry) => entry.title)).toEqual(['Work orders', 'Assets', 'A guide to inspections']);
    expect(chosen.reference.map((entry) => entry.title)).toEqual(['Features', 'Why Acme']);
    expect(chosen.material).toBe('documentation');
  });

  it('keeps a page whose card failed out of the lesson sources, as reference', () => {
    const withoutClaimsCard = siteCards.filter((card) => card.pageId !== 'claims');
    const withoutAssetsCard = [...withoutClaimsCard, ...docsCards.filter((card) => card.pageId !== 'assets')];

    const fromSite = planningPages(prepareCorpus([siteRead], 'en'), cardsById(withoutClaimsCard));
    const fromDocs = planningPages(prepareCorpus([siteRead, docsRead], 'en'), cardsById(withoutAssetsCard));

    expect(fromSite.pages.map((entry) => entry.title)).toEqual(['Features', 'A guide to inspections']);
    expect(fromSite.reference.map((entry) => entry.title)).toEqual(['Why Acme']);
    expect(fromDocs.pages.map((entry) => entry.title)).not.toContain('Assets');
    expect(fromDocs.reference.map((entry) => entry.title)).toContain('Assets');
  });

  it('plans one or two courses from product pages, however many the scope allows, and nothing when all are promotional', async () => {
    const prepared = prepareCorpus([siteRead], 'en');
    const requests: string[] = [];
    const caller: StructuredCaller = {
      async structured(request) {
        const first = request.content[0];
        requests.push(first.type === 'text' ? first.text : '');

        if (request.system.includes('You plan one course')) {
          return request.schema.parse({
            title: 'Getting to know Acme',
            description: 'What Acme is.',
            outcomes: ['One', 'Two', 'Three'],
            level: 'beginner',
            sections: [
              {
                key: 's1',
                title: 'Features',
                objectives: [{ text: 'Explain', bloom: 'understand' }],
                lessons: [
                  {
                    key: 'l1',
                    title: 'Features',
                    sources: [{ pageId: 'p1' }, { pageId: 'p2' }],
                    teaches: [],
                    objectives: []
                  }
                ]
              }
            ],
            openQuestions: []
          });
        }

        return request.schema.parse({
          courses: [
            {
              key: 'know',
              title: 'Getting to know Acme',
              area: 'Acme',
              audience: 'Teams',
              why: 'Start here.',
              kind: 'product',
              pageIds: ['p1', 'p2']
            }
          ],
          excludedPages: []
        });
      }
    } as StructuredCaller;
    const understanding = {
      cards: siteCards.filter((card) => card.pageId !== 'claims'),
      cardFailures: [],
      glossary: [],
      aliasConflicts: []
    };
    const answers = { firstOutcome: 'a', jobRole: 'b', companySize: 'c', learningMethod: 'd' };

    await planStage(caller, { prepared, understanding, answers, courseCount: 4 });
    expect(requests[0]).toContain('Return between 1 and 1 courses.');
    expect(requests[0]).toContain('Getting to know {product}');

    const allPromotional = {
      ...understanding,
      cards: siteCards.map((card) => ({ ...card, type: 'promotional' as const }))
    };
    const none = await planStage(caller, { prepared, understanding: allPromotional, answers, courseCount: 4 });

    expect(none.plans).toEqual([]);
    expect(none.courseList.courses).toEqual([]);
  });
});

describe('cards while sources are read', () => {
  const cardingCaller = () => {
    const prompts: string[] = [];
    const caller: StructuredCaller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        const first = request.content[0];
        prompts.push(first.type === 'text' ? first.text : '');
        if (request.role !== 'card') {
          return request.schema.parse({ aliases: [] }) as z.infer<Schema>;
        }

        return request.schema.parse({
          type: 'how-to',
          audience: [],
          level: 'beginner',
          summary: 'A page.',
          keyFacts: [],
          procedures: [],
          names: [],
          prerequisites: [],
          freshness: { looksObsolete: false, clues: [] }
        }) as z.infer<Schema>;
      }
    };

    return { caller, prompts };
  };

  it('bounds card requests across sources carded at once with one shared limiter', async () => {
    let inFlight = 0;
    let most = 0;
    const caller: StructuredCaller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        inFlight += 1;
        most = Math.max(most, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight -= 1;

        return request.schema.parse({
          type: 'how-to',
          audience: [],
          level: 'beginner',
          summary: 'A page.',
          keyFacts: [],
          procedures: [],
          names: [],
          prerequisites: [],
          freshness: { looksObsolete: false, clues: [] }
        }) as z.infer<Schema>;
      }
    };
    const docs = readStage(
      'docs',
      'docs.acme.com',
      Array.from({ length: 6 }, (_, index) => page('docs.acme.com', `d${index}`, `Doc ${index}`))
    );
    const limiter = new ConcurrencyLimiter(3);

    const runs = await Promise.all([
      cardSource(caller, help, 'en', { concurrency: 48, limiter }),
      cardSource(caller, docs, 'en', { concurrency: 48, limiter })
    ]);

    expect(runs.map((run) => run.cards.size)).toEqual([4, 6]);
    expect(most).toBe(3);
  });

  it('cards only the pages in the corpus language the host already knows', async () => {
    const { caller } = cardingCaller();
    const mixed = readStage('help-center', 'help.acme.com', [
      page('help.acme.com', 'en-1', 'Guide'),
      { ...page('help.acme.com', 'fr-1', 'Guide FR'), locale: 'fr' }
    ]);

    const run = await cardSource(caller, mixed, 'en', { corpusLocale: 'fr' });

    expect([...run.cards.keys()]).toEqual(['fr-1']);
  });

  it('cards one source alone, and the understand stage cards only the pages that have no card yet', async () => {
    const { caller, prompts } = cardingCaller();
    const early = await cardSource(caller, help, 'en');

    expect([...early.cards.keys()].sort()).toEqual(['assets', 'schedules', 'teams', 'work-orders']);

    const prepared = prepareCorpus([help, product], 'en');
    const cardCalls = () => prompts.filter((prompt) => prompt.startsWith('<page ')).length;
    const before = cardCalls();
    const understanding = await understandStage(caller, prepared, { cachedCards: early.cards });

    expect(cardCalls() - before).toBe(1);
    expect(understanding.cards.map((card) => card.pageId).sort()).toEqual([
      'assets',
      'features',
      'schedules',
      'teams',
      'work-orders'
    ]);
  });

  it('cards a page again when its cached card was made from other text', async () => {
    const { caller, prompts } = cardingCaller();
    const early = await cardSource(caller, help, 'en');
    const stale = new Map(early.cards).set('assets', { ...early.cards.get('assets')!, contentHash: 'older-text' });
    const prepared = prepareCorpus([help, product], 'en');
    const cardCalls = () => prompts.filter((prompt) => prompt.startsWith('<page ')).length;
    const before = cardCalls();

    await understandStage(caller, prepared, { cachedCards: stale });

    expect(cardCalls() - before).toBe(2);
  });
});

describe('writeStage', () => {
  it('leaves out an image with no stored copy when no stored images are given', async () => {
    const corpusPage = {
      pageId: 'meters',
      url: 'https://acme.com/docs/meters',
      title: 'Meters',
      path: [],
      order: 0,
      contentHash: 'hash',
      wordCount: 60,
      excluded: null,
      referenceOnly: false,
      blocks: [
        { id: 'm-0', kind: 'paragraph' as const, text: Array(4).fill(SENTENCE).join(' '), headingPath: [] },
        {
          id: 'm-1',
          kind: 'image' as const,
          text: 'The meter menu',
          imageUrl: 'https://acme.com/img/menu.png',
          headingPath: []
        }
      ]
    };
    const caller = {
      async cited(): Promise<
        Array<{
          text: string;
          citations: Array<{ sourceIndex: number; startBlockIndex: number; endBlockIndex: number }>;
        }>
      > {
        return [
          {
            text: `## Lesson: meters\n\n${Array(4).fill(SENTENCE).join(' ')}`,
            citations: [{ sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }]
          }
        ];
      },
      async structured(): Promise<never> {
        throw new Error('no quiz');
      }
    } as unknown as BuildCaller;

    const written = await writeStage(caller, {
      plan: {
        course: {
          key: 'meters',
          title: 'Meters',
          area: 'Meters',
          audience: 'Admins',
          why: 'Start here.',
          kind: 'product',
          pageIds: ['meters']
        },
        title: 'Meters',
        description: 'All about meters.',
        outcomes: ['Explain meters'],
        level: 'beginner',
        sections: [
          {
            key: 's1',
            title: 'Meters',
            objectives: [{ text: 'Explain meters', bloom: 'understand' }],
            lessons: [{ key: 'meters', title: 'Meters', sources: [{ pageId: 'meters' }] }]
          }
        ],
        openQuestions: [],
        issues: []
      },
      corpus: { locale: 'en', pages: [corpusPage], excluded: {} as Corpus['excluded'] },
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(written.course.sections[0].lessons[0].blocks.some((block) => block.type === 'image')).toBe(false);
    expect(written.stats.skippedMedia).toBe(1);
  });
});
