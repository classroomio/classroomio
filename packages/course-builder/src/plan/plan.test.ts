import { describe, expect, it } from 'vitest';
import type * as z from 'zod/v4';
import type { CorpusBlock, CorpusPage } from '../corpus/types';
import type { LlmRequest } from '../llm/types';
import type { GlossaryEntry } from '../understand/glossary';
import type { PageCard } from '../understand/page-card';
import type { StructuredCaller } from '../verify/types';
import { sectionBriefs } from './briefs';
import {
  checkCourseList,
  COURSE_LIST_SYSTEM,
  courseLimits,
  enforceCourseLimits,
  PageRefs,
  planCourseList,
  type PlanInput,
  type CourseListDraft,
  type ListedCourse
} from './course-list';
import {
  checkCoursePlan,
  courseGlossary,
  withLessonSpecs,
  planCourses,
  SECTION_PLAN_SYSTEM,
  sharedProcedures,
  trimToLessonLimit,
  type CoursePlan,
  type SectionPlanDraft
} from './sections';

function page(id: string, title: string, blockCount = 3): CorpusPage {
  const blocks: CorpusBlock[] = Array.from({ length: blockCount }, (_, index) => ({
    id: `${id}-${index}`,
    kind: index === 0 ? 'heading' : 'step',
    text: index === 0 ? title : `Step ${index} of ${title}.`,
    headingPath: []
  }));

  return {
    pageId: `https://acme.com/docs/${id}`,
    url: `https://acme.com/docs/${id}`,
    title,
    path: ['Docs'],
    order: 0,
    contentHash: id,
    blocks,
    wordCount: 100,
    excluded: null,
    referenceOnly: false
  };
}

function card(
  target: CorpusPage,
  type: PageCard['type'],
  procedures: PageCard['procedures'] = [],
  keyFacts: PageCard['keyFacts'] = []
): PageCard {
  return {
    pageId: target.pageId,
    type,
    audience: ['Administrator'],
    level: 'beginner',
    summary: `About ${target.title}.`,
    keyFacts,
    procedures,
    names: [],
    prerequisites: [],
    freshness: { looksObsolete: false, clues: [] },
    media: { screenshots: 0, videos: 0 },
    parts: 1,
    dropped: { facts: 0, procedures: 0, names: 0 }
  };
}

const OVERVIEW = page('overview', 'What Acme does');
const METERS = page('meters', 'Add a meter');
const ALERTS = page('alerts', 'Set an alert');
const FIX = page('fix', 'Fix missing readings');
const PRICING = page('pricing', 'Pricing');
const PAGES = [OVERVIEW, METERS, ALERTS, FIX, PRICING];
const CARDS = new Map<string, PageCard>([
  [OVERVIEW.pageId, card(OVERVIEW, 'overview')],
  [METERS.pageId, card(METERS, 'how-to', [{ title: 'Add a meter', stepCount: 2, blockIds: ['meters-1', 'meters-2'] }])],
  [
    ALERTS.pageId,
    card(
      ALERTS,
      'how-to',
      [],
      Array.from({ length: 25 }, (_, index) => ({ fact: `Alert fact ${index + 1}`, blockIds: ['alerts-1'] }))
    )
  ],
  [FIX.pageId, card(FIX, 'troubleshooting')],
  [PRICING.pageId, card(PRICING, 'promotional')]
]);

function input(courseCount = 2): PlanInput {
  return {
    pages: PAGES,
    cards: CARDS,
    productPages: [{ pageId: 'home', title: 'Acme', text: 'Energy data for every building.' }],
    answers: {
      firstOutcome: 'onboard-customers',
      jobRole: 'customer-education',
      companySize: '51-200',
      learningMethod: 'help-docs'
    },
    courseCount
  };
}

function fakeCaller(
  answer: (request: LlmRequest, index: number) => unknown
): StructuredCaller & { calls: LlmRequest[] } {
  const calls: LlmRequest[] = [];

  return {
    calls,
    async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
      calls.push(request);
      const answered = await answer(request, calls.length - 1);

      return request.schema.parse(answered) as z.infer<Schema>;
    }
  };
}

function promptOf(request: LlmRequest): string {
  const first = request.content[0];

  return first.type === 'text' ? first.text : '';
}

const COURSE_A = {
  key: 'meters',
  title: 'Meters',
  area: 'Meters',
  audience: 'Admins',
  why: 'Customers start here.',
  kind: 'product' as const
};
const COURSE_B = {
  key: 'alerts',
  title: 'Alerts',
  area: 'Alerts',
  audience: 'Admins',
  why: 'Fewer tickets.',
  kind: 'product' as const
};

describe('course list', () => {
  it('names pages by short references, maps them back, and retries once with the problems it found', async () => {
    const caller = fakeCaller((_request, index) =>
      index === 0
        ? { courses: [{ ...COURSE_A, pageIds: ['p1', 'p2', 'p9'] }], excludedPages: [] }
        : {
            courses: [
              { ...COURSE_A, pageIds: ['p1', 'p2', 'p4'] },
              { ...COURSE_B, pageIds: ['p1', 'p3'] }
            ],
            excludedPages: [{ pageId: 'p5', reason: 'marketing' }]
          }
    );

    const list = await planCourseList(caller, input());

    expect(promptOf(caller.calls[0])).toContain('p2 Add a meter [how-to, beginner]');
    expect(promptOf(caller.calls[0])).toContain('Return between 1 and 2 courses.');
    expect(caller.calls[0].role).toBe('planner');
    expect(promptOf(caller.calls[1])).toContain('Unknown page references: p9.');
    expect(promptOf(caller.calls[1])).toContain('in no course and not excluded: p3, p4, p5');
    expect(list.issues).toEqual([]);
    expect(list.courses.map((course) => course.pageIds)).toEqual([
      [OVERVIEW.pageId, METERS.pageId, FIX.pageId],
      [OVERVIEW.pageId, ALERTS.pageId]
    ]);
    expect(list.coverage).toEqual({
      used: [OVERVIEW.pageId, METERS.pageId, ALERTS.pageId, FIX.pageId],
      excluded: [{ pageId: PRICING.pageId, reason: 'marketing' }],
      unplaced: []
    });
  });

  it('keeps problems it could not fix, and does not count a used page as excluded', () => {
    const list = checkCourseList(
      {
        courses: [{ ...COURSE_A, pageIds: ['p1', 'p2'] }],
        excludedPages: [{ pageId: 'p2', reason: 'not needed' }]
      },
      PAGES,
      CARDS,
      new PageRefs(PAGES),
      1
    );

    expect(list.coverage.excluded).toEqual([]);
    expect(list.coverage.unplaced).toEqual([ALERTS.pageId, FIX.pageId, PRICING.pageId]);
    expect(list.issues).toHaveLength(1);
  });

  it('sends back a how-to page given to two courses, and lets overview pages serve several', () => {
    const list = checkCourseList(
      {
        courses: [
          { ...COURSE_A, pageIds: ['p1', 'p2', 'p4'] },
          { ...COURSE_B, pageIds: ['p1', 'p2', 'p3'] }
        ],
        excludedPages: [{ pageId: 'p5', reason: 'marketing' }]
      },
      PAGES,
      CARDS,
      new PageRefs(PAGES),
      { max: 2, topicMax: 0 }
    );

    expect(list.issues).toEqual([
      'How-to page p2 is in both "Meters" and "Alerts"; give each how-to page to one course.'
    ]);
  });

  it('accepts one course up to the limit, and flags none or too many', () => {
    const draft = (count: number) => ({
      courses: Array.from({ length: count }, (_, index) => ({
        ...COURSE_A,
        key: `c${index}`,
        pageIds: ['p1', 'p2', 'p3', 'p4', 'p5']
      })),
      excludedPages: []
    });
    const refs = new PageRefs(PAGES);

    expect(checkCourseList(draft(1), PAGES, CARDS, refs, { max: 2, topicMax: 0 }).issues).toEqual([]);
    expect(checkCourseList(draft(0), PAGES, CARDS, refs, { max: 2, topicMax: 0 }).issues).toContain(
      'Returned 0 courses; between 1 and 2 are needed.'
    );
    expect(checkCourseList(draft(3), PAGES, CARDS, refs, { max: 2, topicMax: 0 }).issues).toContain(
      'Returned 3 courses; between 1 and 2 are needed.'
    );
  });

  it('allows at most two topic courses when product material exists, and all of them when there are only articles', () => {
    const articles = new Map(PAGES.map((entry) => [entry.pageId, card(entry, 'article')]));

    expect(courseLimits(PAGES, CARDS, 4)).toMatchObject({ max: 4, topicMax: 2, productMaterial: true });
    expect(courseLimits(PAGES, CARDS, 1)).toMatchObject({ max: 1, topicMax: 0 });
    expect(courseLimits(PAGES, articles, 4)).toMatchObject({ max: 4, topicMax: 4, productMaterial: false });
    expect(courseLimits(PAGES, CARDS, 4, 2)).toMatchObject({ productMax: 2 });

    const topic = { ...COURSE_A, kind: 'topic' as const, pageIds: ['p1'] };
    const list = checkCourseList(
      { courses: [topic, { ...topic, key: 't2' }, { ...topic, key: 't3' }], excludedPages: [] },
      PAGES,
      CARDS,
      new PageRefs(PAGES),
      { max: 4, topicMax: 2 }
    );

    expect(list.issues).toContain('3 courses are marked "topic"; at most 2 may be, and a product course comes first.');
    expect(list.courses.map((course) => course.kind)).toEqual(['topic', 'topic', 'topic']);
  });

  it('gives the planner the thin-material shapes and the page rung when there is no documentation', async () => {
    const product = { ...METERS, rung: 2 as const };
    const caller = fakeCaller(() => ({
      courses: [{ ...COURSE_A, pageIds: ['p1'] }],
      excludedPages: []
    }));

    await planCourseList(caller, {
      ...input(2),
      pages: [product],
      cards: new Map([[product.pageId, card(product, 'explainer')]]),
      material: 'product-pages'
    });

    const prompt = promptOf(caller.calls[0]);

    expect(prompt).toContain('"Getting to know {product}"');
    expect(prompt).toContain('{Product} questions answered');
    expect(prompt).toContain('p1 Add a meter [explainer, beginner, product page]');
  });
});

function plan(overrides: Partial<SectionPlanDraft> = {}): SectionPlanDraft {
  return {
    title: 'Meters',
    description: 'Meters from start to finish.',
    outcomes: ['Explain meters', 'Add a meter', 'Fix readings'],
    level: 'beginner',
    sections: [
      {
        key: 'basics',
        title: 'What Acme does',
        objectives: [{ text: 'Explain Acme', bloom: 'understand' }],
        lessons: [{ key: 'l1', title: 'Acme', sources: [{ pageId: 'p1' }], teaches: [], objectives: [1] }]
      },
      {
        key: 'add',
        title: 'Add meters',
        objectives: [{ text: 'Add a meter', bloom: 'apply' }],
        lessons: [
          {
            key: 'l2',
            title: 'Add a meter',
            sources: [{ pageId: 'p2', fromBlockId: 'meters-1', toBlockId: 'meters-2' }],
            teaches: ['p2.s1'],
            objectives: [1]
          }
        ]
      }
    ],
    openQuestions: [],
    ...overrides
  };
}

describe('section plans', () => {
  const refs = new PageRefs(PAGES);
  const course = { ...COURSE_A, pageIds: [OVERVIEW.pageId, METERS.pageId] };

  it('accepts a plan that follows the rules and maps its sources to pages and blocks', () => {
    const checked = checkCoursePlan(plan(), course, CARDS, refs);

    expect(checked.issues).toEqual([]);
    expect(checked.sections[1].lessons[0].sources).toEqual([
      { pageId: METERS.pageId, fromBlockId: 'meters-1', toBlockId: 'meters-2' }
    ]);
  });

  it('lists every broken rule', () => {
    const wide = { ...course, pageIds: [OVERVIEW.pageId, METERS.pageId, FIX.pageId, ALERTS.pageId] };
    const draft = plan({
      outcomes: ['Only one'],
      sections: [
        {
          key: 'a',
          title: 'Add meters',
          objectives: [{ text: 'Add a meter', bloom: 'apply' }],
          lessons: [
            {
              key: 'l1',
              title: 'Add',
              sources: [
                { pageId: 'p2', fromBlockId: 'meters-2', toBlockId: 'meters-1' },
                { pageId: 'p2', fromBlockId: 'x-9' }
              ],
              teaches: ['p2.s1', 'p9.f1'],
              objectives: [3]
            }
          ]
        },
        {
          key: 'b',
          title: 'Fix 1',
          objectives: [],
          lessons: [
            {
              key: 'l2',
              title: 'Fix',
              sources: [{ pageId: 'p4' }, { pageId: 'p5' }],
              teaches: ['p2.s1'],
              objectives: []
            }
          ]
        },
        {
          key: 'c',
          title: 'Fix 2',
          objectives: [],
          lessons: [
            {
              key: 'l3',
              title: 'Fix again',
              sources: [{ pageId: 'p4' }, { pageId: 'p7' }],
              teaches: [],
              objectives: []
            }
          ]
        }
      ]
    });

    const checked = checkCoursePlan(draft, wide, CARDS, refs);

    expect(checked.issues).toEqual([
      'On p2, block meters-2 comes after meters-1.',
      'Block x-9 is not on p2.',
      'Lesson "Add" cites no page of this course; it was left out.',
      "p5 is not one of this course's pages.",
      'Lesson "Fix" teaches p2.s1, but p2 is not one of its pages.',
      'Unknown page reference p7.',
      'Section "Add meters" has no lessons.',
      'Objective 1 of "Add meters" ("Add a meter") is served by no lesson.',
      'The course has 1 outcomes; it needs 3 to 5.',
      'The first section must be product knowledge, drawing on an overview or concept page.',
      '2 sections are mostly troubleshooting ("Fix 1", "Fix 2"); at most one may be.',
      'No lesson uses these pages: p1, p2, p3.'
    ]);
  });

  it('sends a plan back when two lessons teach one card item, and warns about procedures no lesson teaches', () => {
    const addSection = (teaches: string[][]) => ({
      key: 'add',
      title: 'Add meters',
      objectives: [{ text: 'Add a meter', bloom: 'apply' as const }],
      lessons: teaches.map((items, index) => ({
        key: `l${index + 2}`,
        title: `Lesson ${index + 2}`,
        sources: [{ pageId: 'p2' }],
        teaches: items,
        objectives: [1]
      }))
    });
    const twice = plan({ sections: [plan().sections[0], addSection([['p2.s1'], ['p2.s1']])] });
    const never = plan({ sections: [plan().sections[0], addSection([[]])] });

    expect(checkCoursePlan(twice, course, CARDS, refs).issues).toEqual([
      'p2.s1 is taught by both "Lesson 2" and "Lesson 3"; teach it in one lesson.'
    ]);
    const checked = checkCoursePlan(never, course, CARDS, refs);
    expect(checked.issues).toEqual(['Lesson "Lesson 2" teaches no page card item; list 1 to 8 in teaches.']);
    expect(checked.warnings).toEqual(['No lesson teaches p2.s1 ("Add a meter").']);
  });

  it('shows the planner each card item with its reference and gives every lesson its spec', async () => {
    const list = { courses: [course], coverage: { used: [], excluded: [], unplaced: [] }, issues: [] };
    const caller = fakeCaller(() => plan());

    const [planned] = await planCourses(caller, input(1), list, []);

    expect(promptOf(caller.calls[0])).toContain('- p2.s1: Add a meter (2 steps) [meters-1, meters-2]');
    expect(planned.sections[1].lessons[0]).toMatchObject({
      teaches: [`${METERS.pageId}#s1`],
      objectives: [1],
      spec: { teaches: [{ id: `${METERS.pageId}#s1`, kind: 'procedure', stepCount: 2 }], objectives: [1] }
    });
  });

  it('does not ask for a product-knowledge first section when the course has no overview or concept page', () => {
    const howToOnly = { ...COURSE_A, pageIds: [METERS.pageId, ALERTS.pageId] };
    const draft = plan({
      sections: [
        {
          key: 'a',
          title: 'Meters and alerts',
          objectives: [],
          lessons: [
            {
              key: 'l1',
              title: 'Add',
              sources: [{ pageId: 'p2' }, { pageId: 'p3' }],
              teaches: ['p2.s1'],
              objectives: []
            }
          ]
        }
      ]
    });

    expect(checkCoursePlan(draft, howToOnly, CARDS, refs).issues).toEqual([]);
  });

  it('asks the section planner role for a course plan', async () => {
    const list = { courses: [course], coverage: { used: [], excluded: [], unplaced: [] }, issues: [] };
    const caller = fakeCaller(() => plan());

    await planCourses(caller, input(1), list, []);

    expect(caller.calls.map((call) => call.role)).toEqual(['sectionPlanner']);
  });

  it('plans courses in parallel and plans again a course that teaches a procedure another course teaches', async () => {
    const list = {
      courses: [
        { ...COURSE_A, pageIds: [OVERVIEW.pageId, METERS.pageId] },
        { ...COURSE_B, pageIds: [OVERVIEW.pageId, METERS.pageId, ALERTS.pageId] }
      ],
      coverage: { used: [], excluded: [], unplaced: [] },
      issues: []
    };
    const alertsPlan = (withMeters: boolean) =>
      plan({
        title: 'Alerts',
        sections: [
          {
            key: 'basics',
            title: 'What Acme does',
            objectives: [],
            lessons: [{ key: 'l1', title: 'Acme', sources: [{ pageId: 'p1' }], teaches: [], objectives: [] }]
          },
          {
            key: 'alerts',
            title: 'Alerts',
            objectives: [],
            lessons: [
              {
                key: 'l2',
                title: 'Set an alert',
                sources: withMeters ? [{ pageId: 'p3' }, { pageId: 'p2' }] : [{ pageId: 'p3' }],
                teaches: withMeters ? ['p3.f1', 'p2.s1'] : ['p3.f1'],
                objectives: []
              }
            ]
          }
        ]
      });
    let releaseFirst: () => void = () => undefined;
    const firstHeld = new Promise<void>((resolve) => (releaseFirst = resolve));
    let firstAnswered = false;
    let secondStartedWhileFirstHeld = false;
    const caller = fakeCaller(async (request, index) => {
      const prompt = promptOf(request);
      if (index === 0) {
        setTimeout(releaseFirst, 50);
        await firstHeld;
        firstAnswered = true;
      }
      if (index === 1) {
        secondStartedWhileFirstHeld = !firstAnswered;
        releaseFirst();
      }
      if (prompt.includes('<course title="Meters"')) return plan();

      return alertsPlan(!prompt.includes('Another course already teaches'));
    });

    const plans = await planCourses(caller, input(), list, []);

    expect(secondStartedWhileFirstHeld).toBe(true);
    expect(caller.calls).toHaveLength(3);
    expect(promptOf(caller.calls[2])).toContain(
      'Another course already teaches "Add a meter" (taught in meters); leave it out.'
    );
    expect(promptOf(caller.calls[2])).toContain('- Meters (Meters)');
    expect(plans.map((coursePlan) => coursePlan.issues)).toEqual([[], ['No lesson uses these pages: p2.']]);
  });

  it('asks no course to leave out a procedure when the course that teaches it first is planned again too', async () => {
    const list = {
      courses: [
        { ...COURSE_A, pageIds: [OVERVIEW.pageId, METERS.pageId] },
        { ...COURSE_B, pageIds: [OVERVIEW.pageId, METERS.pageId] }
      ],
      coverage: { used: [], excluded: [], unplaced: [] },
      issues: []
    };
    const caller = fakeCaller((request) =>
      promptOf(request).includes('<course title="Meters"')
        ? plan({ outcomes: ['Only one'] })
        : plan({ title: 'Alerts', outcomes: ['Only one'] })
    );

    await planCourses(caller, input(), list, []);

    const retries = caller.calls.slice(2).map(promptOf);
    expect(retries).toHaveLength(2);
    expect(retries[1]).toContain('The course has 1 outcomes; it needs 3 to 5.');
    expect(retries.join('\n')).not.toContain('Another course already teaches');
  });

  it('counts a procedure as taught by the lessons that list it, or by the pages of a lesson planned without teaches', () => {
    const cards = new Map(CARDS).set(
      METERS.pageId,
      card(
        METERS,
        'how-to',
        [{ title: 'Add a meter', stepCount: 2, blockIds: ['meters-1', 'meters-2'] }],
        [{ fact: 'Meters report hourly.', blockIds: ['meters-1'] }]
      )
    );
    const pages = new Map(PAGES.map((entry) => [entry.pageId, entry]));
    const coursePlan = (key: string, teaches?: string[]): CoursePlan => ({
      course: { ...COURSE_A, key, pageIds: [METERS.pageId] },
      title: key,
      description: '',
      outcomes: [],
      level: 'beginner',
      sections: [
        {
          key: 's',
          title: 'Meters',
          objectives: [],
          lessons: [
            { key: 'l', title: 'Meters', sources: [{ pageId: METERS.pageId }], ...(teaches ? { teaches } : {}) }
          ]
        }
      ],
      openQuestions: [],
      issues: []
    });
    const procedure = `${METERS.pageId}#s1`;
    const shared = [{ id: procedure, title: 'Add a meter', teacher: 'a' }];

    expect(
      sharedProcedures([coursePlan('a', [procedure]), coursePlan('b', [`${METERS.pageId}#f1`])], pages, cards)
    ).toEqual(new Map());
    expect(
      sharedProcedures([coursePlan('a', [procedure]), coursePlan('b', [procedure])], pages, cards).get('b')
    ).toEqual(shared);
    expect(sharedProcedures([coursePlan('a', [procedure]), coursePlan('b')], pages, cards).get('b')).toEqual(shared);
  });

  it('does not credit a legacy lesson whose sources cover only part of a procedure', () => {
    const cards = new Map(CARDS).set(
      METERS.pageId,
      card(
        METERS,
        'how-to',
        [{ title: 'Add a meter', stepCount: 2, blockIds: ['meters-1', 'meters-2'] }],
        [{ fact: 'Meters report hourly.', blockIds: ['meters-1'] }]
      )
    );
    const pages = new Map(PAGES.map((entry) => [entry.pageId, entry]));
    const legacy = (sources: Array<{ pageId: string; fromBlockId?: string; toBlockId?: string }>): CoursePlan => ({
      course: { ...COURSE_A, key: 'a', pageIds: [METERS.pageId] },
      title: 'a',
      description: '',
      outcomes: [],
      level: 'beginner',
      sections: [
        {
          key: 's',
          title: 'Meters',
          objectives: [],
          lessons: [{ key: 'l', title: 'Meters', sources, objectives: [] }]
        }
      ],
      openQuestions: [],
      issues: []
    });
    const explicit = (key: string): CoursePlan => ({
      ...legacy([{ pageId: METERS.pageId }]),
      course: { ...COURSE_A, key, pageIds: [METERS.pageId] },
      title: key
    });

    const partial = legacy([{ pageId: METERS.pageId, fromBlockId: 'meters-1', toBlockId: 'meters-1' }]);
    const whole = legacy([{ pageId: METERS.pageId }]);

    expect(sharedProcedures([partial, explicit('b')], pages, cards).get('b')).toBeUndefined();
    expect(sharedProcedures([whole, explicit('b')], pages, cards).get('b')).toEqual([
      { id: `${METERS.pageId}#s1`, title: 'Add a meter', teacher: 'a' }
    ]);
  });

  it('reports a procedure no course still teaches after the retry leaves it out', async () => {
    const cards = new Map([
      [METERS.pageId, card(METERS, 'how-to', [{ title: 'Calibrate', stepCount: 1, blockIds: ['meters-1'] }])],
      [ALERTS.pageId, card(ALERTS, 'how-to', [{ title: 'Silence', stepCount: 1, blockIds: ['alerts-1'] }])]
    ]);
    const lessons = (sources: string[], teaches: string[]) => [
      { key: 'l', title: 'Teach', sources: sources.map((pageId) => ({ pageId })), teaches, objectives: [] }
    ];
    const draft = (courseLessons: ReturnType<typeof lessons>) =>
      plan({
        title: 'T',
        sections: [{ key: 's', title: 'S', objectives: [], lessons: courseLessons }]
      });
    const list = {
      courses: [
        { ...COURSE_A, key: 'a', title: 'A', pageIds: [METERS.pageId] },
        { ...COURSE_A, key: 'b', title: 'B', pageIds: [METERS.pageId, ALERTS.pageId] },
        { ...COURSE_A, key: 'c', title: 'C', pageIds: [ALERTS.pageId] }
      ],
      coverage: { used: [], excluded: [], unplaced: [] },
      issues: []
    };
    const caller = fakeCaller((request, index) => {
      if (index === 0) return draft(lessons(['p2'], ['p2.s1']));
      if (index === 1) return draft(lessons(['p2', 'p3'], ['p2.s1', 'p3.s1']));
      if (index === 2) return draft(lessons(['p3'], ['p3.s1']));

      return draft(lessons(index === 3 ? ['p2', 'p3'] : ['p3'], []));
    });

    const plans = await planCourses(caller, { ...input(3), cards }, list, []);

    expect(caller.calls).toHaveLength(5);
    expect(plans[2].issues).toContain(
      'No course still teaches "Silence" (taught in b) after the retry; teach it in one course.'
    );
    expect(plans.flatMap((coursePlan) => coursePlan.issues).join('\n')).not.toContain(
      'No course still teaches "Calibrate"'
    );
  });
});

describe('thin material plans', () => {
  const refs = new PageRefs(PAGES);
  const course = { ...COURSE_A, pageIds: [METERS.pageId, ALERTS.pageId] };

  function lessons(count: number): SectionPlanDraft {
    return plan({
      sections: [
        {
          key: 'a',
          title: 'Features',
          objectives: [],
          lessons: Array.from({ length: count }, (_, index) => ({
            key: `l${index}`,
            title: `Lesson ${index}`,
            sources: [{ pageId: 'p2' }, { pageId: 'p3' }],
            teaches: [`p3.f${index + 1}`],
            objectives: []
          }))
        }
      ]
    });
  }

  it('limits a course built from product pages to 5 lessons, and leaves documentation courses alone', () => {
    expect(checkCoursePlan(lessons(6), course, CARDS, refs, 'product-pages').issues).toEqual([
      'The course has 6 lessons; one built from product pages has 3 to 5.'
    ]);
    expect(checkCoursePlan(lessons(5), course, CARDS, refs, 'product-pages').issues).toEqual([]);
    expect(checkCoursePlan(lessons(6), course, CARDS, refs).issues).toEqual([]);
  });

  it('limits every other course to 20 lessons, and cuts a plan still over it after the retry', () => {
    expect(checkCoursePlan(lessons(21), course, CARDS, refs).issues).toEqual([
      'The course has 21 lessons; at most 20. Merge related lessons, each teaching from several pages.'
    ]);
    expect(checkCoursePlan(lessons(20), course, CARDS, refs).issues).toEqual([]);

    const trimmed = trimToLessonLimit(checkCoursePlan(lessons(23), course, CARDS, refs), CARDS, refs);

    expect(trimmed.sections[0].lessons).toHaveLength(20);
    expect(trimmed.issues.at(-1)).toBe('Cut to 20 lessons, leaving out "Lesson 20", "Lesson 21", "Lesson 22".');
  });

  it('names the pages and objectives only the cut lessons covered, and warns again for the lessons kept', () => {
    const wide = { ...course, pageIds: [METERS.pageId, ALERTS.pageId] };
    const draft = lessons(21);
    const [section] = draft.sections;
    section.objectives = [
      { text: 'Use alerts', bloom: 'apply' },
      { text: 'Add a meter', bloom: 'apply' }
    ];
    section.lessons = section.lessons.map((lesson, index) =>
      index === 20
        ? { ...lesson, sources: [{ pageId: 'p2' }], teaches: ['p2.s1'], objectives: [2] }
        : { ...lesson, sources: [{ pageId: 'p3' }], objectives: [1] }
    );
    const checked = checkCoursePlan(draft, wide, CARDS, refs);

    const trimmed = trimToLessonLimit(checked, CARDS, refs);

    expect(checked.warnings).toEqual([]);
    expect(trimmed.issues.slice(-3)).toEqual([
      'Cut to 20 lessons, leaving out "Lesson 20".',
      'After the cut, no lesson uses these pages: p2.',
      'After the cut, objective 2 of "Features" ("Add a meter") is served by no lesson.'
    ]);
    expect(trimmed.warnings).toEqual([]);
  });

  it('tells the section planner the course kind and material, and the rules for each', async () => {
    const caller = fakeCaller(() => lessons(3));
    const topic = { ...course, kind: 'topic' as const };

    await planCourses(
      caller,
      { ...input(1), pages: [METERS, ALERTS], material: 'product-pages' },
      { courses: [topic], coverage: { used: [], excluded: [], unplaced: [] }, issues: [] },
      []
    );
    const system = caller.calls[0].system as string;

    expect(promptOf(caller.calls[0])).toContain('kind="topic" material="product-pages"');
    expect(system).toContain('marked "topic"');
    expect(system).toContain('product course, plan 3 to 5 lessons');
  });

  it('cuts a product course from product pages to five lessons after the retry, and leaves topic courses alone', async () => {
    const twoSections = plan({
      sections: [
        { key: 'a', title: 'A', objectives: [], lessons: lessons(4).sections[0].lessons },
        {
          key: 'b',
          title: 'B',
          objectives: [],
          lessons: lessons(3).sections[0].lessons.map((lesson, index) => ({
            ...lesson,
            key: `b-${lesson.key}`,
            teaches: [`p3.f${index + 11}`]
          }))
        }
      ]
    });
    const caller = fakeCaller(() => twoSections);
    const topic = { ...course, key: 'topic', kind: 'topic' as const };

    const plans = await planCourses(
      caller,
      { ...input(2), pages: [METERS, ALERTS], material: 'product-pages' },
      { courses: [course, topic], coverage: { used: [], excluded: [], unplaced: [] }, issues: [] },
      []
    );
    const [product, topicPlan] = plans.map((coursePlan) =>
      coursePlan.sections.map((section) => section.lessons.map((lesson) => lesson.key))
    );

    expect(product).toEqual([['l0', 'l1', 'l2', 'l3'], ['b-l0']]);
    expect(plans[0].issues.at(-1)).toBe('Cut to 5 lessons, leaving out "Lesson 1", "Lesson 2".');
    expect(topicPlan).toEqual([
      ['l0', 'l1', 'l2', 'l3'],
      ['b-l0', 'b-l1', 'b-l2']
    ]);
    expect(trimToLessonLimit(plans[1], CARDS, new PageRefs(PAGES), 'documentation')).toBe(plans[1]);
  });
});

describe('course limits after the retry', () => {
  const topic = (key: string) => ({ ...COURSE_A, key, title: key, kind: 'topic' as const, pageIds: ['p3'] });
  const product = (key: string, pageIds: string[]) => ({ ...COURSE_A, key, title: key, pageIds });

  it('keeps product courses first up to their cap, fills with topic courses and puts a product course first', async () => {
    const tooMany = {
      courses: [topic('t1'), product('p-a', ['p1', 'p2']), topic('t2'), product('p-b', ['p4']), topic('t3')],
      excludedPages: [{ pageId: 'p5', reason: 'pricing' }]
    };
    const caller = fakeCaller(() => tooMany);

    const cards = new Map(CARDS).set(ALERTS.pageId, card(ALERTS, 'article'));
    const list = await planCourseList(caller, { ...input(3), cards, productCourseMax: 1 });

    expect(promptOf(caller.calls[0])).toContain('At most 1 may be product courses');
    expect(promptOf(caller.calls[0])).toContain('At most 2 may be topic courses, and a product course comes first.');
    expect(list.courses.map((course) => [course.key, course.kind])).toEqual([
      ['p-a', 'product'],
      ['t1', 'topic'],
      ['t2', 'topic']
    ]);
    expect(list.coverage.excluded).toContainEqual({ pageId: FIX.pageId, reason: 'Its course was over the limit.' });
    expect(list.coverage.unplaced).toEqual([]);
    expect(list.issues).toEqual([]);
  });

  it('keeps a course to its first 30 pages and leaves the rest for later', () => {
    const many = Array.from({ length: 40 }, (_, index) => page(`m${index}`, `Page ${index}`));
    const refs = new PageRefs(many);
    const ids = many.map((_, index) => `p${index + 1}`);
    const enforced = enforceCourseLimits(
      {
        courses: [product('big', ['p999', ...ids]), product('small', ['p1', 'p2'])],
        excludedPages: []
      },
      courseLimits(many, CARDS, 2),
      refs
    );

    expect(enforced.courses[0].pageIds).toEqual(ids.slice(0, 30));
    expect(enforced.excludedPages).toEqual([
      ...ids.slice(30).map((pageId) => ({ pageId, reason: 'Left for later: its course was full.' })),
      { pageId: 'p999', reason: 'Unknown page reference.' }
    ]);
  });

  it('takes non-article pages back out of a topic course the retry keeps', async () => {
    const cards = new Map(CARDS).set(FIX.pageId, card(FIX, 'article'));
    const draft = {
      courses: [
        { ...COURSE_A, pageIds: ['p1', 'p2', 'p3'] },
        { ...COURSE_B, key: 'topic', title: 'Readings', kind: 'topic' as const, pageIds: ['p2', 'p4'] }
      ],
      excludedPages: []
    };
    const caller = fakeCaller(() => draft);

    const list = await planCourseList(caller, { ...input(3), cards });
    const topic = list.courses.find((course) => course.key === 'topic')!;

    expect(caller.calls).toHaveLength(2);
    expect(topic.pageIds).toEqual([FIX.pageId]);
    expect(list.issues).not.toContainEqual(expect.stringContaining('still draws on p2'));
    expect(list.coverage.used).toContain(METERS.pageId);
    expect(list.coverage.unplaced).not.toContain(METERS.pageId);
  });

  it('ignores a left-for-later entry for a page a course uses', () => {
    const list = checkCourseList(
      {
        courses: [{ ...COURSE_A, pageIds: ['p1', 'p2'] }],
        excludedPages: [{ pageId: 'p1', reason: 'Left for later' }]
      },
      PAGES,
      CARDS,
      new PageRefs(PAGES),
      courseLimits(PAGES, CARDS, 2)
    );

    expect(list.issues.filter((issue) => /left for later/i.test(issue))).toEqual([]);
  });

  it('asks for another course before leaving pages for later', () => {
    const limits = courseLimits(PAGES, CARDS, 2);
    const list = checkCourseList(
      {
        courses: [{ ...COURSE_A, pageIds: ['p1', 'p2', 'p3', 'p4'] }],
        excludedPages: [{ pageId: 'p5', reason: 'Left for later' }]
      },
      PAGES,
      CARDS,
      new PageRefs(PAGES),
      limits
    );

    expect(list.issues).toContain(
      '1 pages are left for later while 1 of 2 courses are planned; add a course for them.'
    );
  });

  it('leaves pages for later only when every course is full', () => {
    const list = checkCourseList(
      {
        courses: [{ ...COURSE_A, pageIds: ['p1', 'p2', 'p3', 'p4'] }],
        excludedPages: [{ pageId: 'p5', reason: 'Left for later' }]
      },
      PAGES,
      CARDS,
      new PageRefs(PAGES),
      courseLimits(PAGES, CARDS, 1)
    );

    expect(list.issues).toEqual([
      '1 pages are left for later while "Meters" has 4 of 30 pages; add them to a course with room before leaving any for later.'
    ]);
  });

  it('asks again when a topic course draws on a page that is not an article', () => {
    const cards = new Map(CARDS).set(FIX.pageId, card(FIX, 'article'));
    const check = (topicPages: string[]) =>
      checkCourseList(
        {
          courses: [
            { ...COURSE_A, pageIds: ['p1', 'p2', 'p3'] },
            { ...COURSE_B, key: 'topic', title: 'Readings', kind: 'topic', pageIds: topicPages }
          ],
          excludedPages: [{ pageId: 'p5', reason: 'marketing' }]
        },
        PAGES,
        cards,
        new PageRefs(PAGES),
        courseLimits(PAGES, cards, 2)
      ).issues;

    expect(check(['p4'])).toEqual([]);
    expect(check(['p1', 'p4'])).toEqual([
      'Topic course "Readings" draws on p1, which are not articles; a topic course uses only article pages, so move them to a product course or exclude them.'
    ]);
  });

  it('cannot invent a product course, so it reports a list without one', () => {
    const limits = courseLimits(PAGES, CARDS, 2);
    const enforced = enforceCourseLimits(
      { courses: [topic('t1'), topic('t2'), topic('t3')], excludedPages: [] },
      limits,
      new PageRefs(PAGES)
    );
    const list = checkCourseList(enforced, PAGES, CARDS, new PageRefs(PAGES), limits);

    expect(list.courses.map((course) => course.key)).toEqual(['t1']);
    expect(list.issues).toContain('The first course must be a product course.');
  });
});

describe('planning language', () => {
  it('tells both planners to write titles in the corpus language', async () => {
    const caller = fakeCaller((request) =>
      request.system === COURSE_LIST_SYSTEM
        ? {
            courses: [{ ...COURSE_A, pageIds: ['p1', 'p2', 'p3', 'p4'] }],
            excludedPages: [{ pageId: 'p5', reason: 'x' }]
          }
        : plan()
    );
    const french = { ...input(1), locale: 'fr' };

    const list = await planCourseList(caller, french);
    await planCourses(caller, french, list, []);

    expect(COURSE_LIST_SYSTEM).toContain('in the language of the pages');
    expect(SECTION_PLAN_SYSTEM).toContain('section and lesson titles');
    expect(caller.calls.length).toBeGreaterThanOrEqual(2);
    expect(caller.calls.every((call) => promptOf(call).includes('<language>fr</language>'))).toBe(true);
  });
});

describe('briefs and glossary', () => {
  const glossary: GlossaryEntry[] = [
    { name: 'Save', kind: 'button', pageIds: [OVERVIEW.pageId, METERS.pageId, ALERTS.pageId], aliases: [] },
    { name: 'Meters', kind: 'screen', pageIds: [METERS.pageId], aliases: [] },
    { name: 'Alerts', kind: 'screen', pageIds: [ALERTS.pageId], aliases: [] }
  ];

  it('gives each section exactly the blocks its lessons cite, its sibling titles and the names its pages use', () => {
    const checked = checkCoursePlan(
      plan(),
      { ...COURSE_A, pageIds: [OVERVIEW.pageId, METERS.pageId] },
      CARDS,
      new PageRefs(PAGES)
    );
    const briefs = sectionBriefs(checked, new Map(PAGES.map((entry) => [entry.pageId, entry])), glossary);

    expect(briefs[1].lessons[0].sources[0].blocks.map((block) => block.id)).toEqual(['meters-1', 'meters-2']);
    expect(briefs[1].siblingTitles).toEqual(['What Acme does']);
    expect(briefs[1].glossary.map((entry) => entry.name)).toEqual(['Save', 'Meters']);
    expect(briefs[0].lessons[0].sources[0].blocks).toHaveLength(3);
  });

  it('leaves out of a course glossary the buttons on most of its pages', () => {
    const names = courseGlossary(glossary, new Set([OVERVIEW.pageId, METERS.pageId, ALERTS.pageId]));

    expect(names.map((entry) => entry.name)).toEqual(['Meters', 'Alerts']);
  });

  it('counts only the course pages when deciding a button is generic', () => {
    const elsewhere = ['a', 'b', 'c', 'd', 'e'].map((id) => `https://acme.com/docs/${id}`);
    const exportButton: GlossaryEntry = {
      name: 'Export',
      kind: 'button',
      pageIds: [METERS.pageId, ...elsewhere],
      aliases: []
    };
    const names = courseGlossary([...glossary, exportButton], new Set([OVERVIEW.pageId, METERS.pageId, ALERTS.pageId]));

    expect(names.map((entry) => entry.name)).toEqual(['Meters', 'Alerts', 'Export']);
  });
});

function courseListProduct(key: string, pageIds: string[]): CourseListDraft['courses'][number] {
  return { key, title: key, area: key, audience: 'Admins', why: 'Customers start here.', kind: 'product', pageIds };
}

describe('enforceCourseLimits', () => {
  it('counts a page listed several times once toward the page cap', () => {
    const repeated = [...Array.from({ length: 30 }, () => 'p1'), 'p2'];

    const enforced = enforceCourseLimits(
      { courses: [courseListProduct('big', repeated)], excludedPages: [] },
      { max: 1, topicMax: 0, productMax: 1, productMaterial: true },
      new PageRefs(PAGES)
    );

    expect(enforced.courses[0].pageIds).toEqual(['p1', 'p2']);
    expect(enforced.excludedPages).toEqual([]);
  });
});

function sectionsPage(id: string): CorpusPage {
  return {
    pageId: `https://acme.com/docs/${id}`,
    url: `https://acme.com/docs/${id}`,
    title: id,
    path: ['Docs'],
    order: 0,
    contentHash: id,
    blocks: [{ id: `${id}-0`, kind: 'paragraph', text: `About ${id}.`, headingPath: [] }],
    wordCount: 100,
    excluded: null,
    referenceOnly: false
  };
}

function overviewCard(target: CorpusPage): PageCard {
  return {
    pageId: target.pageId,
    type: 'overview',
    audience: [],
    level: 'beginner',
    summary: `About ${target.title}.`,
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

const SECTIONS_PAGES = [sectionsPage('one'), sectionsPage('two'), sectionsPage('three')];
const SECTIONS_CARDS = new Map(SECTIONS_PAGES.map((entry) => [entry.pageId, overviewCard(entry)]));
const REFS = new PageRefs(SECTIONS_PAGES);
const COURSE: ListedCourse = {
  key: 'acme',
  title: 'Acme',
  area: 'Acme',
  audience: 'Admins',
  why: 'Customers start here.',
  kind: 'product',
  pageIds: SECTIONS_PAGES.map((entry) => entry.pageId)
};

function sectionsDraft(
  sections: Array<{ key: string; lessons: Array<{ key: string; pageRef: string; teaches?: string[] }> }>
): SectionPlanDraft {
  return {
    title: 'Acme',
    description: 'Acme from start to finish.',
    outcomes: ['Explain Acme', 'Use Acme', 'Fix Acme'],
    level: 'beginner',
    sections: sections.map((section) => ({
      key: section.key,
      title: `Section ${section.key}`,
      objectives: [],
      lessons: section.lessons.map((lesson) => ({
        key: lesson.key,
        title: `Lesson ${lesson.key}`,
        sources: [{ pageId: lesson.pageRef }],
        teaches: lesson.teaches ?? [],
        objectives: []
      }))
    })),
    openQuestions: []
  };
}

describe('checkCoursePlan', () => {
  it('makes repeated section and lesson keys unique, so each lesson keeps its own spec', () => {
    const checked = checkCoursePlan(
      sectionsDraft([
        { key: 'same', lessons: [{ key: 'intro', pageRef: 'p1' }] },
        {
          key: 'same',
          lessons: [
            { key: 'intro', pageRef: 'p2' },
            { key: 'intro', pageRef: 'p3' }
          ]
        }
      ]),
      COURSE,
      SECTIONS_CARDS,
      REFS
    );

    expect(checked.sections.map((section) => section.key)).toEqual(['same', 'same-2']);
    expect(checked.sections.flatMap((section) => section.lessons.map((lesson) => lesson.key))).toEqual([
      'intro',
      'intro-2',
      'intro-3'
    ]);
  });

  it('gives each renamed lesson the spec of what it teaches', () => {
    const cards = new Map(
      SECTIONS_PAGES.map((entry) => [
        entry.pageId,
        { ...overviewCard(entry), keyFacts: [{ fact: `${entry.title} fact`, blockIds: [`${entry.title}-0`] }] }
      ])
    );
    const checked = checkCoursePlan(
      sectionsDraft([
        { key: 'same', lessons: [{ key: 'intro', pageRef: 'p1', teaches: ['p1.f1'] }] },
        {
          key: 'same',
          lessons: [
            { key: 'intro', pageRef: 'p2', teaches: ['p2.f1'] },
            { key: 'intro', pageRef: 'p3', teaches: ['p3.f1'] }
          ]
        }
      ]),
      COURSE,
      cards,
      REFS
    );
    const pages = new Map(SECTIONS_PAGES.map((entry) => [entry.pageId, entry]));

    const specced = withLessonSpecs(checked, pages, cards, []);

    expect(
      specced.sections.flatMap((section) =>
        section.lessons.map((lesson) => [lesson.key, lesson.spec?.teaches.map((item) => item.id)])
      )
    ).toEqual([
      ['intro', [`${SECTIONS_PAGES[0].pageId}#f1`]],
      ['intro-2', [`${SECTIONS_PAGES[1].pageId}#f1`]],
      ['intro-3', [`${SECTIONS_PAGES[2].pageId}#f1`]]
    ]);
  });

  it('finds an item taught twice even when the first lesson has no title', () => {
    const draft = sectionsDraft([
      {
        key: 'basics',
        lessons: [
          { key: 'a', pageRef: 'p1', teaches: [] },
          { key: 'b', pageRef: 'p1', teaches: [] }
        ]
      }
    ]);
    const cards = new Map(SECTIONS_CARDS).set(SECTIONS_PAGES[0].pageId, {
      ...overviewCard(SECTIONS_PAGES[0]),
      keyFacts: [{ fact: 'One fact', blockIds: ['one-0'] }]
    });
    draft.sections[0].lessons[0] = { ...draft.sections[0].lessons[0], title: '', teaches: ['p1.f1'] };
    draft.sections[0].lessons[1] = { ...draft.sections[0].lessons[1], teaches: ['p1.f1'] };

    const checked = checkCoursePlan(draft, COURSE, cards, REFS);

    expect(checked.issues).toContain('p1.f1 is taught by both "" and "Lesson b"; teach it in one lesson.');
  });

  it('sends back a section without lessons', () => {
    const draft = sectionsDraft([
      {
        key: 'basics',
        lessons: [
          { key: 'a', pageRef: 'p1' },
          { key: 'b', pageRef: 'p2' },
          { key: 'c', pageRef: 'p3' }
        ]
      },
      { key: 'empty', lessons: [] }
    ]);

    expect(checkCoursePlan(draft, COURSE, SECTIONS_CARDS, REFS).issues).toEqual([
      'Section "Section empty" has no lessons.'
    ]);
  });

  it('sends back a lesson that lists more items than it may teach, keeping the first ones', () => {
    const facts = Array.from({ length: 9 }, (_, index) => ({ fact: `Fact ${index + 1}`, blockIds: ['one-0'] }));
    const cards = new Map(SECTIONS_CARDS).set(SECTIONS_PAGES[0].pageId, {
      ...overviewCard(SECTIONS_PAGES[0]),
      keyFacts: facts
    });
    const lessonItems = (count: number) => Array.from({ length: count }, (_, index) => `p1.f${index + 1}`);
    const draftTeaching = (count: number) =>
      sectionsDraft([
        {
          key: 'basics',
          lessons: [
            { key: 'a', pageRef: 'p1', teaches: lessonItems(count) },
            { key: 'b', pageRef: 'p2' },
            { key: 'c', pageRef: 'p3' }
          ]
        }
      ]);

    const nine = checkCoursePlan(draftTeaching(9), COURSE, cards, REFS);

    expect(nine.issues).toEqual(['Lesson "Lesson a" teaches 9 items; at most 8. Move the rest to other lessons.']);
    expect(nine.sections[0].lessons[0].teaches).toHaveLength(8);
    expect(checkCoursePlan(draftTeaching(8), COURSE, cards, REFS).issues).toEqual([]);
  });

  it('sends back a product course from product pages with fewer than three lessons', () => {
    const twoLessons = sectionsDraft([
      {
        key: 'basics',
        lessons: [
          { key: 'a', pageRef: 'p1' },
          { key: 'b', pageRef: 'p2' }
        ]
      }
    ]);

    const checked = checkCoursePlan(
      twoLessons,
      { ...COURSE, pageIds: COURSE.pageIds.slice(0, 2) },
      SECTIONS_CARDS,
      REFS,
      'product-pages'
    );

    expect(checked.issues).toContain('The course has 2 lessons; one built from product pages has 3 to 5.');
  });

  it('renames sections keyed final or practice, so they never collide with the final quiz or practice tasks', () => {
    const checked = checkCoursePlan(
      sectionsDraft([
        { key: 'final', lessons: [{ key: 'a', pageRef: 'p1' }] },
        { key: 'practice', lessons: [{ key: 'b', pageRef: 'p2' }] },
        { key: 'basics', lessons: [{ key: 'c', pageRef: 'p3' }] }
      ]),
      COURSE,
      SECTIONS_CARDS,
      REFS
    );

    expect(checked.sections.map((section) => section.key)).toEqual(['final-2', 'practice-2', 'basics']);
  });
});
