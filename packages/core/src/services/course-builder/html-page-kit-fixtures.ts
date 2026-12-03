import { checkVisual, runProgram, VISUAL_LESSONS, type PageLabels } from '@cio/course-builder';

import { visualPageContent, type TKitPageKind } from './html-page-kit';
import { DEFAULT_PAGE_LABELS, PAGE_CONTRACT_VERSION, pageSizes, type TPageData, type TPageDataOf } from './html-pages';

/**
 * The data the harness drives the visual kit's kinds with, in the four shapes of `html-page-fixtures.ts`, the series it
 * measures their heights on, and the pages of the test-set lessons whose visual passes its checks.
 */

const ARABIC_KIT_LABELS: Required<Pick<PageLabels, TKitPageKind>> = {
  tryit: {
    hint: 'اختر خيارًا لكل شرط لترى ما يحدث.',
    outcome: 'ما يحدث',
    silent: 'لا يذكر الدرس ذلك.',
    cases: 'كل الحالات التي يذكرها الدرس'
  },
  challenge: {
    hint: 'غيّر الأرقام لترى كيف تُحسب النتيجة.',
    goals: 'الأهداف',
    reached: 'تحقق {n} من {total}',
    goalOne: 'غيّر {input} لتصل إلى {total}.',
    goalTwo: 'غيّر {input} و {other} لتصل إلى {total}.',
    showMe: 'أرني',
    done: 'تحقق',
    reset: 'عودة إلى المثال'
  },
  parts: {
    hint: 'تنقّل بين الأجزاء واحدًا تلو الآخر، أو اختر أي جزء.',
    previous: 'السابق',
    next: 'التالي',
    restart: 'ابدأ من جديد',
    step: 'الجزء {n} من {total}',
    contains: 'يتكوّن من'
  }
};

type TKitData<K extends TKitPageKind> = TPageDataOf<K>;
type TContent<K extends TKitPageKind> = Omit<TKitData<K>, 'version' | 'lang' | 'dir' | 'title' | 'labels' | 'kind'>;

function kitPage<K extends TKitPageKind>(kind: K, lang: string, title: string, content: TContent<K>): TKitData<K> {
  return {
    version: PAGE_CONTRACT_VERSION,
    lang,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    title,
    labels: lang === 'ar' ? ARABIC_KIT_LABELS[kind] : DEFAULT_PAGE_LABELS[kind],
    kind,
    ...content
  } as unknown as TKitData<K>;
}

const sized = (index: number, value: string, length: number) =>
  `${index + 1} ${value.repeat(Math.ceil(length / value.length))}`.slice(0, length).trim();
const LONG_NAME = 'Configurationmanagementdatabaseidentifier record ';
const LONG_TEXT = 'Plan the quarterly inspection of a fleet of vehicles across several depots and regions. ';
const HOSTILE = '</script><script>alert(1)</script>';
const HOSTILE_TAG = '<img src=x onerror=alert(1)>';

type TChallenge = TContent<'challenge'>;

/** A challenge with its example's result and each goal's total worked out by the formula, as `formulaGoals` would. */
function challenge(
  content: Omit<TChallenge, 'example' | 'goals'> & {
    example: Record<string, number>;
    goals: Array<{ changed: string[]; inputs: Record<string, number> }>;
  }
): TChallenge {
  const total = (inputs: Record<string, number>) =>
    content.terms.reduce((sum, term) => sum + runProgram(term.program, inputs), 0);

  return {
    ...content,
    example: { inputs: content.example, result: total(content.example) },
    goals: content.goals.map((goal, index) => {
      const inputs = { ...content.example, ...goal.inputs };

      return { id: `g${index + 1}`, inputs, changed: goal.changed, total: total(inputs) };
    })
  };
}

const choices = (condition: number, texts: string[]) =>
  texts.map((text, index) => ({ id: `c${condition}o${index + 1}`, text }));

export const KIT_PAGE_FIXTURES: { [K in TKitPageKind]: Record<'small' | 'large' | 'rtl' | 'hostile', TKitData<K>> } = {
  tryit: {
    small: kitPage('tryit', 'en', 'Which invoices a customer receives', {
      conditions: [
        { id: 'c1', label: 'Plan', choices: choices(1, ['Free plan', 'Pro plan']) },
        { id: 'c2', label: 'Billing', choices: choices(2, ['Monthly billing', 'Yearly billing']) }
      ],
      cases: [
        { id: 'k1', when: ['c1o1', 'c2o1'], then: 'No invoice is sent.' },
        { id: 'k2', when: ['c1o2', 'c2o1'], then: 'An invoice is sent on the first day of each month.' },
        { id: 'k3', when: ['c1o2', 'c2o2'], then: 'One invoice is sent when the plan renews each year.' }
      ]
    }),
    large: kitPage('tryit', 'en', sized(0, LONG_TEXT, 200), {
      conditions: [1, 2].map((condition) => ({
        id: `c${condition}`,
        label: sized(condition, LONG_TEXT, 120),
        choices: choices(
          condition,
          [0, 1].map((index) => sized(index, condition === 1 ? LONG_NAME : LONG_TEXT, 120))
        )
      })),
      cases: [
        { id: 'k1', when: ['c1o1', 'c2o1'], then: sized(0, LONG_NAME, 300) },
        { id: 'k2', when: ['c1o2', null], then: sized(1, LONG_TEXT, 200) }
      ]
    }),
    rtl: kitPage('tryit', 'ar', 'أي فاتورة يتلقاها العميل', {
      conditions: [
        { id: 'c1', label: 'الخطة', choices: choices(1, ['الخطة المجانية', 'الخطة المدفوعة']) },
        { id: 'c2', label: 'الدفع', choices: choices(2, ['دفع شهري', 'دفع سنوي']) }
      ],
      cases: [
        { id: 'k1', when: ['c1o1', null], then: 'لا تُرسل أي فاتورة.' },
        { id: 'k2', when: ['c1o2', 'c2o1'], then: 'تُرسل فاتورة في أول كل شهر.' }
      ]
    }),
    hostile: kitPage('tryit', 'en', HOSTILE, {
      conditions: [
        { id: 'c1', label: HOSTILE_TAG, choices: choices(1, [HOSTILE, '<b>bold</b>']) },
        { id: 'c2', choices: choices(2, ['{n} & {total}', '\'\u2028"&<>']) }
      ],
      cases: [
        { id: 'k1', when: ['c1o1', 'c2o1'], then: HOSTILE_TAG },
        { id: 'k2', when: ['c1o2', null], then: '<a href="https://example.com">link</a>' }
      ]
    })
  },
  challenge: {
    small: kitPage(
      'challenge',
      'en',
      'Monthly cost of a support plan',
      challenge({
        result: { label: 'Monthly cost', unit: '$', unitBefore: true },
        inputs: [
          { id: 'seats', label: 'Seats', control: 'slider', min: 1, max: 20, step: 1 },
          { id: 'hours', label: 'Extra hours', unit: 'h', control: 'number', step: 1 },
          { id: 'support', label: 'Priority support', control: 'toggle', step: 1 }
        ],
        limits: [],
        terms: [
          { id: 't1', label: 'Seats', note: 'Each seat costs $12 a month.', program: ['$seats', 12, '*'] },
          { id: 't2', label: 'Extra hours', note: 'Each extra hour costs $30.', program: ['$hours', 30, '*'] },
          { id: 't3', label: 'Priority support', note: 'Priority support adds $50.', program: ['$support', 50, '*'] }
        ],
        example: { seats: 5, hours: 2, support: 1 },
        goals: [
          { changed: ['seats'], inputs: { seats: 10 } },
          { changed: ['hours'], inputs: { hours: 3 } },
          { changed: ['seats', 'support'], inputs: { seats: 8, support: 0 } }
        ],
        numbers: { decimal: '.', group: ',', decimals: 0 }
      })
    ),
    large: kitPage(
      'challenge',
      'en',
      sized(0, LONG_TEXT, 120),
      challenge({
        result: { label: sized(0, LONG_NAME, 120), unit: 'credits' },
        inputs: [
          { id: 'in1', label: sized(1, LONG_NAME, 120), unit: 'credits', control: 'slider', min: 0, max: 500, step: 1 },
          { id: 'in2', label: sized(2, LONG_TEXT, 120), unit: 'hours', control: 'number', step: 0.01 },
          { id: 'in3', label: sized(3, LONG_TEXT, 120), control: 'toggle', step: 1 }
        ],
        limits: [{ inputs: ['in1', 'in2'], max: 300 }],
        terms: [
          {
            id: 't1',
            label: sized(1, LONG_NAME, 120),
            note: sized(1, LONG_TEXT, 300),
            program: ['$in1', 1234.5, '*', '$in2', 100, '*', '+']
          },
          {
            id: 't2',
            label: sized(2, LONG_TEXT, 120),
            note: sized(2, LONG_NAME, 300),
            program: ['$in3', 999999, '*', '$in1', '$in2', 'max:2', 'neg', '+']
          }
        ],
        example: { in1: 200, in2: 2.5, in3: 1 },
        goals: [
          { changed: ['in1'], inputs: { in1: 250 } },
          { changed: ['in2', 'in3'], inputs: { in2: 3.75, in3: 0 } }
        ],
        numbers: { decimal: '.', group: ',', decimals: 2 }
      })
    ),
    rtl: kitPage(
      'challenge',
      'ar',
      'التكلفة الشهرية لخطة الدعم',
      challenge({
        result: { label: 'التكلفة الشهرية', unit: 'دينار' },
        inputs: [
          { id: 'seats', label: 'عدد المقاعد', control: 'slider', min: 1, max: 10, step: 1 },
          { id: 'hours', label: 'الساعات الإضافية', unit: 'ساعة', control: 'number', step: 0.5 }
        ],
        limits: [],
        terms: [
          { id: 't1', label: 'المقاعد', note: 'كل مقعد بسعر 2,5 دينار.', program: ['$seats', 2.5, '*'] },
          { id: 't2', label: 'الساعات الإضافية', note: 'كل ساعة إضافية بسعر 4 دنانير.', program: ['$hours', 4, '*'] }
        ],
        example: { seats: 4, hours: 1.5 },
        goals: [
          { changed: ['seats'], inputs: { seats: 6 } },
          { changed: ['seats', 'hours'], inputs: { seats: 2, hours: 3 } }
        ],
        numbers: { decimal: ',', group: '.', decimals: 1 }
      })
    ),
    hostile: kitPage(
      'challenge',
      'en',
      HOSTILE,
      challenge({
        result: { label: HOSTILE_TAG, unit: '<b>x</b>' },
        inputs: [
          { id: 'a', label: HOSTILE, control: 'number', step: 1 },
          { id: 'b', label: '{input} {other} {total}', control: 'slider', min: 0, max: 9, step: 1 }
        ],
        limits: [],
        terms: [
          { id: 't1', label: HOSTILE_TAG, note: '<a href="https://example.com">link</a>', program: ['$a', '$b', '+'] }
        ],
        example: { a: 1, b: 2 },
        goals: [
          { changed: ['a'], inputs: { a: 5 } },
          { changed: ['b'], inputs: { b: 7 } }
        ],
        numbers: { decimal: '.', group: '', decimals: 0 }
      })
    )
  },
  parts: {
    small: kitPage('parts', 'en', 'The parts of a work order', {
      whole: 'Work order',
      parts: [
        { id: 'p1', name: 'Header', role: 'Names the asset and the date the work is due.' },
        { id: 'p2', name: 'Tasks', role: 'Lists the work to carry out, one task at a time.' },
        { id: 'p3', name: 'Checklist', role: 'Holds the checks each task needs.', parent: 'p2' },
        { id: 'p4', name: 'Sign-off', role: 'Records who finished the work and when.' }
      ]
    }),
    large: kitPage('parts', 'en', sized(0, LONG_TEXT, 200), {
      whole: sized(0, LONG_NAME, 120),
      parts: [undefined, 'p1', 'p2', 'p2', undefined, 'p5', undefined].map((parent, index) => ({
        id: `p${index + 1}`,
        name: sized(index, index % 3 ? LONG_TEXT : LONG_NAME, 120),
        ...(index === 6 ? {} : { role: sized(index, LONG_TEXT, 300) }),
        ...(parent ? { parent } : {})
      }))
    }),
    rtl: kitPage('parts', 'ar', 'أجزاء أمر العمل', {
      whole: 'أمر العمل',
      parts: [
        { id: 'p1', name: 'الترويسة', role: 'تذكر الأصل وموعد إنجاز العمل.' },
        { id: 'p2', name: 'المهام', role: 'تسرد العمل المطلوب مهمة تلو الأخرى.' },
        { id: 'p3', name: 'قائمة التحقق', role: 'تضم الفحوص التي تحتاجها كل مهمة.', parent: 'p2' },
        { id: 'p4', name: 'التوقيع', role: 'يسجل من أنهى العمل ومتى.' }
      ]
    }),
    hostile: kitPage('parts', 'en', HOSTILE, {
      whole: HOSTILE_TAG,
      parts: [
        { id: 'p1', name: HOSTILE, role: '<a href="https://example.com">link</a>' },
        { id: 'p2', name: '<b>bold</b>', parent: 'p1' },
        { id: 'p3', name: '{n} of {total}', role: HOSTILE_TAG }
      ]
    })
  }
};

const MEDIUM_TEXT = 'Create a work order for a planned inspection and assign it to the right technician.';
const MEDIUM_NAME = 'Maintenance window';

/** The kit's kinds at several sizes, for the harness to measure their heights on. */
export function kitHeightFixtures(): Array<{ key: string; size: number; data: TPageData }> {
  const measured = (data: TPageData) => {
    const [[key, size]] = pageSizes(data);

    return { key, size, data };
  };
  const four = (condition: number) =>
    choices(
      condition,
      [1, 2, 3, 4].map((n) => `${MEDIUM_NAME} ${n}`)
    );

  return [
    ...[2, 6, 10, 16].map((count) =>
      measured(
        kitPage('tryit', 'en', 'Planned maintenance basics', {
          conditions: [
            { id: 'c1', label: 'Asset', choices: four(1) },
            { id: 'c2', label: 'Window', choices: four(2) }
          ],
          cases: Array.from({ length: count }, (_, index) => ({
            id: `k${index + 1}`,
            when: [`c1o${(index % 4) + 1}`, `c2o${Math.floor(index / 4) + 1}`],
            then: `${index + 1}: ${MEDIUM_TEXT}`
          }))
        })
      )
    ),
    ...[1, 2, 4, 5].map((count) => {
      const ids = Array.from({ length: count }, (_, index) => `in${index + 1}`);

      return measured(
        kitPage(
          'challenge',
          'en',
          'Planned maintenance basics',
          challenge({
            result: { label: 'Hours of work', unit: 'h' },
            inputs: ids.map((id, index) => ({ id, label: `${MEDIUM_NAME} ${index + 1}`, control: 'number', step: 1 })),
            limits: [],
            terms: ids.map((id, index) => ({
              id: `t${index + 1}`,
              label: `${MEDIUM_NAME} ${index + 1}`,
              note: MEDIUM_TEXT,
              program: [`$${id}`, index + 2, '*']
            })),
            example: Object.fromEntries(ids.map((id) => [id, 3])),
            goals: [
              { changed: ['in1'], inputs: { in1: 5 } },
              { changed: ['in1'], inputs: { in1: 7 } }
            ],
            numbers: { decimal: '.', group: ',', decimals: 0 }
          })
        )
      );
    }),
    ...[2, 5, 9, 14].map((count) =>
      measured(
        kitPage('parts', 'en', 'Planned maintenance basics', {
          whole: 'Work order',
          parts: Array.from({ length: count }, (_, index) => ({
            id: `p${index + 1}`,
            name: `${MEDIUM_NAME} ${index + 1}`,
            role: MEDIUM_TEXT,
            ...(index % 3 === 2 ? { parent: `p${index}` } : {})
          }))
        })
      )
    )
  ];
}

/**
 * The page of each test-set lesson whose visual passes `checkVisual` against the lesson, built as the course builder
 * builds it, with the English labels: what the harness, the stories and the screenshots show.
 */
export function kitLessonPages(): Array<{ lesson: string; data: TPageData }> {
  return VISUAL_LESSONS.flatMap((entry) => {
    if (!entry.visual || entry.excluded || checkVisual(entry.visual, entry).length) return [];
    const content = visualPageContent(entry.visual, entry);

    return [
      {
        lesson: entry.id,
        data: {
          version: PAGE_CONTRACT_VERSION,
          lang: entry.locale,
          dir: 'ltr',
          title: entry.title,
          labels: DEFAULT_PAGE_LABELS[content.kind],
          ...content
        } as TPageData
      }
    ];
  });
}
