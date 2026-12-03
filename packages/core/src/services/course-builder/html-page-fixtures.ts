import type { PageLabels } from '@cio/course-builder';

import {
  DEFAULT_PAGE_LABELS,
  PAGE_CONTRACT_VERSION,
  PAGE_TEXT_LIMITS,
  PRACTICE_MAX_ITEMS,
  PRACTICE_MIN_ITEMS,
  type TPageData,
  type TPageDataOf,
  type TPageKind,
  type TPracticeRound,
  pageSizes
} from './html-pages';
import { KIT_PAGE_FIXTURES, kitHeightFixtures } from './html-page-kit-fixtures';

/**
 * The data the harness drives every page kind with, in four shapes: small, large (long texts at their length limits),
 * right-to-left and hostile (strings that look like markup or script), and the series it measures heights on.
 */

const ARABIC_LABELS: PageLabels = {
  practice: {
    matchInstruction: 'طابق كل مصطلح مع معناه.',
    orderInstruction: 'رتّب الخطوات.',
    check: 'تحقق',
    retry: 'حاول مرة أخرى',
    next: 'التالي',
    restart: 'ابدأ من جديد',
    moveUp: 'إلى الأعلى',
    moveDown: 'إلى الأسفل',
    result: '{correct} من {total} صحيحة',
    round: '{n} / {total}'
  },
  recap: {
    title: 'ملخص الدورة',
    previous: 'السابق',
    next: 'التالي',
    slide: '{n} / {total}',
    youCanNow: 'يمكنك الآن:',
    keyTerms: 'المصطلحات الأساسية',
    outcomes: 'ما يمكنك فعله الآن'
  },
  reference: {
    title: 'مرجع سريع',
    filter: 'تصفية',
    terms: 'المصطلحات الأساسية',
    procedures: 'الإجراءات',
    figures: 'الأرقام',
    taughtIn: 'الدرس: {lesson}',
    noMatches: 'لا توجد نتائج',
    showAll: 'عرض الكل ({n})'
  },
  map: {
    title: 'خريطة الدورة',
    hint: 'اختر درسًا لترى ما يغطيه.',
    objectives: 'في هذا الدرس',
    keyTerms: 'المصطلحات الأساسية',
    lessons: 'الدروس: {n}'
  },
  dashboard: { measure: 'اعرض' }
};

export type TFixtureName = 'small' | 'large' | 'rtl' | 'hostile';

function page<K extends TPageKind>(
  kind: K,
  lang: string,
  title: string,
  content: Omit<TPageDataOf<K>, 'version' | 'lang' | 'dir' | 'title' | 'labels' | 'kind'>
): TPageDataOf<K> {
  const labels = (lang === 'ar' ? ARABIC_LABELS : DEFAULT_PAGE_LABELS)[kind];

  return {
    version: PAGE_CONTRACT_VERSION,
    lang,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    title,
    labels,
    kind,
    ...content
  } as unknown as TPageDataOf<K>;
}

/** `text` repeated and cut to `length` characters, numbered so items stay distinct. */
const sized = (index: number, value: string, length: number) =>
  `${index + 1} ${value.repeat(Math.ceil(length / value.length))}`.slice(0, length).trim();

const LONG_WORD = 'Configurationmanagementdatabaseidentifier record ';
const LONG_POINT = 'Plan the quarterly inspection of a fleet of vehicles across several depots and regions. ';

function practice(lang: string, title: string, pairs: Array<[string, string]>, prompt: string, steps: string[]) {
  return page('practice', lang, title, {
    rounds: [
      { type: 'match', pairs: pairs.map(([term, meaning], index) => ({ id: `p${index + 1}`, term, meaning })) },
      { type: 'order', prompt, steps: steps.map((text, index) => ({ id: `s${index + 1}`, text })) }
    ]
  });
}

export const PAGE_FIXTURES: { [K in TPageKind]: Record<TFixtureName, TPageDataOf<K>> } = {
  practice: {
    small: practice(
      'en',
      'Work orders',
      [
        ['Work order', 'A request to carry out a maintenance task on an asset.'],
        ['Asset', 'A piece of equipment the team maintains.'],
        ['Technician', 'The person who carries out the work.']
      ],
      'Create a work order.',
      ['Open the asset.', 'Choose the work order type.', 'Save the work order.']
    ),
    large: practice(
      'en',
      sized(0, 'Preventive maintenance planning and the configuration management database in practice. ', 200),
      Array.from({ length: PRACTICE_MAX_ITEMS }, (_, index): [string, string] => [
        sized(index, LONG_WORD, PAGE_TEXT_LIMITS.term),
        sized(
          index,
          'The record that lists every asset, its location, its owner and the history of the work done on it. ',
          PAGE_TEXT_LIMITS.practiceMeaning
        )
      ]),
      sized(0, LONG_POINT, 200),
      Array.from({ length: PRACTICE_MAX_ITEMS }, (_, index) =>
        sized(
          index,
          'Open the vehicle record, confirm the odometer reading, attach the inspection checklist and assign the depot lead. ',
          PAGE_TEXT_LIMITS.step
        )
      )
    ),
    rtl: practice(
      'ar',
      'أوامر العمل',
      [
        ['أمر العمل', 'طلب لتنفيذ مهمة صيانة على أصل.'],
        ['الأصل', 'قطعة من المعدات يصونها الفريق.'],
        ['الفني', 'الشخص الذي ينفذ العمل.'],
        ['الموقع', 'المكان الذي يوجد فيه الأصل.']
      ],
      'أنشئ أمر عمل.',
      ['افتح الأصل.', 'اختر نوع أمر العمل.', 'عيّن الفني.', 'احفظ أمر العمل.']
    ),
    hostile: practice(
      'en',
      '</script><script>alert(1)</script>',
      [
        ['<img src=x onerror=alert(2)>', 'A "quoted" meaning with \'apostrophes\' & ampersands.'],
        ['{correct} & {total}', 'Text with a line\u2028separator and <b>tags</b>.'],
        ['__PRACTICE_DATA__', '<!-- comment --> and ]]> and $& and $1.']
      ],
      '<svg onload=alert(3)>',
      ['<script>alert(4)</script>', 'javascript:alert(5)', '<a href="https://example.com">link</a>']
    )
  },
  recap: {
    small: page('recap', 'en', 'Work orders basics', {
      sections: [
        {
          title: 'Create work orders',
          points: ['Create a work order from an asset.', 'Assign a technician to a work order.'],
          terms: ['Work order', 'Technician']
        },
        { title: 'Close work orders', points: ['Close a finished work order.'], terms: ['Asset'] }
      ],
      outcomes: ['Run a work order from request to close.']
    }),
    large: page('recap', 'en', sized(0, LONG_POINT, 200), {
      sections: Array.from({ length: 3 }, (_, section) => ({
        title: sized(section, LONG_POINT, 200),
        points: Array.from({ length: 4 }, (_, index) => sized(index, LONG_POINT, PAGE_TEXT_LIMITS.point)),
        terms: Array.from({ length: 6 }, (_, index) => sized(index, LONG_WORD, PAGE_TEXT_LIMITS.term))
      })),
      outcomes: Array.from({ length: 3 }, (_, index) => sized(index, LONG_POINT, PAGE_TEXT_LIMITS.point))
    }),
    rtl: page('recap', 'ar', 'أساسيات أوامر العمل', {
      sections: [
        {
          title: 'إنشاء أوامر العمل',
          points: ['أنشئ أمر عمل من أصل.', 'عيّن فنيًا لأمر العمل.'],
          terms: ['أمر العمل', 'الفني']
        },
        { title: 'إغلاق أوامر العمل', points: ['أغلق أمر عمل منتهيًا.'], terms: ['الأصل'] }
      ],
      outcomes: ['أدر أمر العمل من الطلب حتى الإغلاق.']
    }),
    hostile: page('recap', 'en', '</script><script>alert(1)</script>', {
      sections: [
        {
          title: '<img src=x onerror=alert(2)>',
          points: ['<b>bold</b> & {n} of {total}'],
          terms: ['<script>alert(3)</script>']
        },
        { title: 'javascript:alert(4)', points: ['<!-- comment --> and ]]> and $& and $1.'], terms: [] }
      ],
      outcomes: ['<a href="https://example.com">link</a>']
    })
  },
  reference: {
    small: page('reference', 'en', 'Work orders basics', {
      terms: [
        {
          term: 'Work order',
          meaning: 'A request to carry out a maintenance task on an asset.',
          lesson: 'Create work orders'
        },
        { term: 'Asset', meaning: 'A piece of equipment the team maintains.', lesson: 'Assets' }
      ],
      procedures: [
        {
          id: 'r1',
          title: 'Create work orders',
          lesson: 'Create work orders',
          steps: [
            { heading: 'Open the asset', body: 'Find the asset in the list.' },
            { heading: 'Add a work order', body: '' }
          ]
        }
      ],
      tables: [
        {
          caption: 'Response times',
          label: 'Priority',
          columns: ['Target', 'Median'],
          rows: [
            { label: 'High', values: ['4 h', '3 h'] },
            { label: 'Low', values: ['48 h', '30 h'] }
          ]
        }
      ]
    }),
    large: page('reference', 'en', sized(0, LONG_POINT, 200), {
      terms: Array.from({ length: 5 }, (_, index) => ({
        term: sized(index, LONG_WORD, PAGE_TEXT_LIMITS.term),
        meaning: sized(index, LONG_POINT, PAGE_TEXT_LIMITS.meaning),
        lesson: sized(index, LONG_POINT, 120)
      })),
      fold: { terms: 3, procedures: 1 },
      procedures: Array.from({ length: 3 }, (_, procedure) => ({
        id: `r${procedure + 1}`,
        title: sized(procedure, LONG_POINT, 160),
        lesson: sized(procedure, LONG_POINT, 120),
        steps: Array.from({ length: 2 }, (_, index) => ({
          heading: sized(index, LONG_WORD, 120),
          body: sized(index, LONG_POINT, 300)
        }))
      })),
      tables: [
        {
          caption: sized(0, LONG_POINT, 160),
          label: 'Depot',
          columns: ['Vehicles inspected', 'Faults found', sized(0, LONG_WORD, 60)],
          rows: Array.from({ length: 5 }, (_, index) => ({
            label: sized(index, LONG_WORD, 60),
            values: ['1,234,567', '98.5%', 'CHF 12,345,678.90']
          }))
        }
      ]
    }),
    rtl: page('reference', 'ar', 'أساسيات أوامر العمل', {
      terms: [
        { term: 'أمر العمل', meaning: 'طلب لتنفيذ مهمة صيانة على أصل.', lesson: 'إنشاء أوامر العمل' },
        { term: 'الأصل', meaning: 'قطعة من المعدات يصونها الفريق.', lesson: 'الأصول' }
      ],
      procedures: [
        {
          id: 'r1',
          title: 'إنشاء أمر عمل',
          lesson: 'إنشاء أوامر العمل',
          steps: [{ heading: 'افتح الأصل', body: 'ابحث عن الأصل.' }]
        }
      ],
      tables: [
        {
          caption: 'أوقات الاستجابة',
          label: 'الأولوية',
          columns: ['الهدف'],
          rows: [
            { label: 'عالية', values: ['4 س'] },
            { label: 'منخفضة', values: ['48 س'] }
          ]
        }
      ]
    }),
    hostile: page('reference', 'en', '</script><script>alert(1)</script>', {
      terms: [
        { term: '<img src=x onerror=alert(2)>', meaning: 'A "quoted" meaning & {lesson}.', lesson: '<b>tags</b>' },
        { term: '__PAGE_DATA__', meaning: '<!-- comment --> and ]]> and $& and $1.', lesson: 'javascript:alert(3)' }
      ],
      procedures: [
        {
          id: 'r1',
          title: '<svg onload=alert(4)>',
          lesson: '<i>lesson</i> & {lesson}',
          steps: [{ heading: '<script>alert(5)</script>', body: '<a href="https://example.com">link</a>' }]
        }
      ],
      tables: []
    })
  },
  map: {
    small: page('map', 'en', 'Work orders basics', {
      sections: [
        {
          title: 'Getting started',
          lessons: [
            {
              id: 'l1',
              title: 'What a work order is',
              points: ['Explain what a work order records.'],
              terms: ['Work order']
            },
            { id: 'l2', title: 'Assets', points: [], terms: ['Asset'] }
          ]
        },
        {
          title: 'Daily work',
          lessons: [
            { id: 'l3', title: 'Close a work order', points: ['Close a finished work order.'], terms: [] },
            { id: 'l4', title: 'Further reading', points: [], terms: [] }
          ]
        }
      ]
    }),
    large: page('map', 'en', sized(0, LONG_POINT, 200), {
      accordion: true,
      sections: Array.from({ length: 3 }, (_, section) => ({
        title: sized(section, LONG_POINT, 160),
        lessons: Array.from({ length: 3 }, (_, index) => ({
          id: `l${section}-${index}`,
          title: sized(index, LONG_POINT, 120),
          points: Array.from({ length: 2 }, (_, point) => sized(point, LONG_POINT, 200)),
          terms: Array.from({ length: 3 }, (_, term) => sized(term, LONG_WORD, PAGE_TEXT_LIMITS.term))
        }))
      }))
    }),
    rtl: page('map', 'ar', 'أساسيات أوامر العمل', {
      sections: [
        {
          title: 'البداية',
          lessons: [{ id: 'l1', title: 'ما هو أمر العمل', points: ['اشرح ما يسجله أمر العمل.'], terms: ['أمر العمل'] }]
        },
        { title: 'العمل اليومي', lessons: [{ id: 'l2', title: 'أغلق أمر عمل', points: [], terms: ['الأصل'] }] }
      ]
    }),
    hostile: page('map', 'en', '</script><script>alert(1)</script>', {
      sections: [
        {
          title: '<img src=x onerror=alert(2)>',
          lessons: [{ id: 'l1', title: '<b>tags</b>', points: ['{n} & {total}'], terms: ['<script>alert(3)</script>'] }]
        },
        {
          title: 'javascript:alert(4)',
          lessons: [{ id: 'l2', title: '<!-- comment -->', points: ['$& and $1.'], terms: [] }]
        }
      ]
    })
  },
  dashboard: {
    small: page('dashboard', 'en', 'Salaries by level', {
      groups: [
        {
          id: 'g1',
          rows: ['Junior', 'Mid', 'Senior'],
          measures: [
            {
              id: 'm1',
              name: 'Median salary',
              values: [32000, 45000, 60000],
              shown: ['£32,000', '£45,000', '£60,000']
            },
            {
              id: 'm2',
              name: 'Starting salary',
              values: [28000, 40000, 52000],
              shown: ['£28,000', '£40,000', '£52,000']
            }
          ]
        }
      ]
    }),
    large: page('dashboard', 'en', sized(0, LONG_POINT, 200), {
      groups: [12, 2].map((rows, group) => ({
        id: `g${group + 1}`,
        name: sized(group, LONG_WORD, PAGE_TEXT_LIMITS.cell),
        rows: Array.from({ length: rows }, (_, index) => sized(index, LONG_WORD, PAGE_TEXT_LIMITS.cell)),
        measures: Array.from({ length: 4 }, (_, measure) => ({
          id: `m${measure + 1}`,
          name: sized(measure, LONG_WORD, 60),
          values: Array.from({ length: rows }, (_, index) => (index + 1 + group) * 1_234_567.89),
          shown: Array.from({ length: rows }, (_, index) => `CHF ${((index + 1 + group) * 1_234_567.89).toFixed(2)}`)
        }))
      }))
    }),
    rtl: page('dashboard', 'ar', 'الرواتب حسب المستوى', {
      groups: [
        {
          id: 'g1',
          name: 'الرياض',
          rows: ['مبتدئ', 'متوسط', 'خبير'],
          measures: [
            { id: 'm1', name: 'الراتب الوسيط', values: [32, 45, 60], shown: ['32', '45', '60'] },
            { id: 'm2', name: 'راتب البداية', values: [28, 40, 52], shown: ['28', '40', '52'] }
          ]
        },
        {
          id: 'g2',
          name: 'جدة',
          rows: ['مبتدئ', 'خبير'],
          measures: [
            { id: 'm1', name: 'الراتب الوسيط', values: [30, 58], shown: ['30', '58'] },
            { id: 'm2', name: 'راتب البداية', values: [26, 50], shown: ['26', '50'] }
          ]
        }
      ]
    }),
    hostile: page('dashboard', 'en', '</script><script>alert(1)</script>', {
      groups: [
        {
          id: 'g1',
          name: '<b>group</b>',
          rows: ['<img src=x onerror=alert(2)>', '<b>tags</b>'],
          measures: [
            { id: 'm1', name: '<script>alert(3)</script>', values: [1, 2], shown: ['$&', '$1'] },
            { id: 'm2', name: 'javascript:alert(4)', values: [0, 5], shown: ['0', '5'] }
          ]
        },
        {
          id: 'g2',
          name: '{n} & {total}',
          rows: ['$&', '__PAGE_DATA__', '<!-- x -->'],
          measures: [
            { id: 'm1', name: '<script>alert(3)</script>', values: [3, 0, 1], shown: ['3', '0', '1'] },
            { id: 'm2', name: 'javascript:alert(4)', values: [2, 2, 2], shown: ['2', '2', '2'] }
          ]
        }
      ]
    })
  },
  ...KIT_PAGE_FIXTURES
};

const MEDIUM_POINT = 'Create a work order for a planned inspection and assign it to the right technician.';
const MEDIUM_TERM = 'Maintenance window';
const MEDIUM_MEANING = 'A recurring period, agreed in advance, when planned work may interrupt the service.';

function practiceRound(type: TPracticeRound['type'], count: number): TPracticeRound {
  return type === 'match'
    ? {
        type,
        pairs: Array.from({ length: count }, (_, index) => ({
          id: `p${index + 1}`,
          term: `${MEDIUM_TERM} ${index + 1}`,
          meaning: `${index + 1}: ${MEDIUM_MEANING}`
        }))
      }
    : {
        type,
        prompt: MEDIUM_POINT,
        steps: Array.from({ length: count }, (_, index) => ({
          id: `s${index + 1}`,
          text: `${index + 1}: open the asset record, choose the work order type and confirm the technician.`
        }))
      };
}

/**
 * Data the harness measures a theme's heights on at 360 px, medium-length text: each key `pageSizes` reports, at
 * several sizes.
 */
export function pageHeightFixtures(): Array<{ key: string; size: number; data: TPageData }> {
  const practiceCounts = Array.from(
    { length: PRACTICE_MAX_ITEMS - PRACTICE_MIN_ITEMS + 1 },
    (_, i) => i + PRACTICE_MIN_ITEMS
  );
  const points = (count: number) => Array.from({ length: count }, (_, index) => `${index + 1}: ${MEDIUM_POINT}`);
  const terms = (count: number) => Array.from({ length: count }, (_, index) => `${MEDIUM_TERM} ${index + 1}`);
  const measured = (data: TPageData) => {
    const [[key, size]] = pageSizes(data);

    return { key, size, data };
  };

  return [
    ...practiceCounts.flatMap((count) =>
      (['match', 'order'] as const).map((type) => ({
        key: `practice:${type}`,
        size: count,
        data: {
          ...PAGE_FIXTURES.practice.small,
          title: 'Planned maintenance basics',
          rounds: [practiceRound(type, count)]
        }
      }))
    ),
    ...[1, 3, 5, 8].map((count) =>
      measured(
        page('recap', 'en', 'Planned maintenance basics', {
          sections: [
            { title: 'Plan the work', points: points(count), terms: terms(count) },
            { title: 'Do the work', points: points(1), terms: [] }
          ],
          outcomes: []
        })
      )
    ),
    ...[4, 10, 20, 30].map((count) =>
      measured(
        page('reference', 'en', 'Planned maintenance basics', {
          terms: Array.from({ length: count }, (_, index) => ({
            term: `${MEDIUM_TERM} ${index + 1}`,
            meaning: MEDIUM_MEANING,
            lesson: 'Plan the work'
          })),
          procedures: Array.from({ length: count }, (_, index) => ({
            id: `r${index + 1}`,
            title: `${MEDIUM_POINT.slice(0, 40)} ${index + 1}`,
            lesson: 'Plan the work',
            steps: [{ heading: 'Open the asset', body: MEDIUM_POINT }]
          })),
          tables: []
        })
      )
    ),
    ...[false, true].flatMap((accordion) =>
      [2, 4, 6, 8].map((count) =>
        measured(
          page('map', 'en', 'Planned maintenance basics', {
            ...(accordion ? { accordion } : {}),
            sections: Array.from({ length: accordion ? 4 : 2 }, (_, section) => ({
              title: `Part ${section + 1}`,
              lessons: Array.from({ length: count }, (_, index) => ({
                id: `l${section}-${index}`,
                title: `${MEDIUM_POINT.slice(0, 20 + index * 8)} ${index + 1}`,
                points: points(Math.min(3, count)),
                terms: terms(3)
              }))
            }))
          })
        )
      )
    ),
    ...[2, 6, 10, 16, 20].map((rows) =>
      measured(
        page('dashboard', 'en', 'Planned maintenance basics', {
          groups: [
            {
              id: 'g1',
              rows: terms(rows),
              measures: [1, 2].map((measure) => ({
                id: `m${measure}`,
                name: `Measure ${measure}`,
                values: Array.from({ length: rows }, (_, index) => index + measure),
                shown: Array.from({ length: rows }, (_, index) => `${index + measure} h`)
              }))
            }
          ]
        })
      )
    ),
    ...kitHeightFixtures()
  ];
}
