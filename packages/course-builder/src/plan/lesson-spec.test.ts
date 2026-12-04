import { describe, expect, it } from 'vitest';

import type { CorpusBlock, CorpusPage } from '../corpus/types';
import type { GlossaryEntry } from '../understand/glossary';
import type { PageCard } from '../understand/page-card';
import { lessonSpecs, parseTaughtRef, taughtItem, widenSources, wordBand } from './lesson-spec';

function words(count: number, word = 'reading'): string {
  return Array.from({ length: count }, () => word).join(' ');
}

const BLOCKS: CorpusBlock[] = [
  { id: 'm-0', kind: 'heading', text: 'Meters', headingPath: [] },
  { id: 'm-1', kind: 'paragraph', text: `Open the Meter list to see ${words(98)}.`, headingPath: [] },
  { id: 'm-2', kind: 'step', text: 'Click Add meter.', headingPath: [], stepNumber: 1 },
  { id: 'm-3', kind: 'step', text: 'Enter the Serial number and save.', headingPath: [], stepNumber: 2 },
  { id: 'm-4', kind: 'paragraph', text: 'Meters report every 15 minutes.', headingPath: [] }
];

const PAGE = {
  pageId: 'meters',
  url: 'https://acme.com/meters',
  title: 'Meters',
  blocks: BLOCKS
} as unknown as CorpusPage;
const PAGES = new Map([[PAGE.pageId, PAGE]]);

const CARD = {
  pageId: 'meters',
  type: 'how-to',
  keyFacts: [
    { fact: 'The Meter list shows every meter.', blockIds: ['m-1'] },
    { fact: 'Meters report every 15 minutes.', blockIds: ['m-4'] }
  ],
  procedures: [{ title: 'Add a meter', stepCount: 2, blockIds: ['m-2', 'm-3'] }]
} as unknown as PageCard;
const CARDS = new Map([[CARD.pageId, CARD]]);

function entry(name: string, kind: GlossaryEntry['kind'] = 'screen'): GlossaryEntry {
  return { name, kind, pageIds: ['meters'], aliases: [] };
}

describe('taught items', () => {
  it('reads planner references and resolves ids to the card item', () => {
    expect(parseTaughtRef(' P3.F2 ')).toEqual({ pageRef: 'p3', kind: 'fact', number: 2 });
    expect(parseTaughtRef('p3.s1')).toEqual({ pageRef: 'p3', kind: 'procedure', number: 1 });
    expect(parseTaughtRef('p3.x1')).toBeNull();
    expect(parseTaughtRef('fact 2')).toBeNull();

    expect(taughtItem('meters#f2', CARDS)).toEqual({
      id: 'meters#f2',
      kind: 'fact',
      pageId: 'meters',
      text: 'Meters report every 15 minutes.',
      blockIds: ['m-4']
    });
    expect(taughtItem('meters#s1', CARDS)).toMatchObject({ kind: 'procedure', stepCount: 2 });
    expect(taughtItem('meters#f3', CARDS)).toBeNull();
    expect(taughtItem('meters#f0', CARDS)).toBeNull();
    expect(taughtItem('other#f1', CARDS)).toBeNull();
  });

  it('stretches a block range to the blocks its taught items cite, and leaves whole pages alone', () => {
    const items = [taughtItem('meters#f2', CARDS)!];

    expect(widenSources([{ pageId: 'meters', fromBlockId: 'm-2', toBlockId: 'm-3' }], items, PAGES)).toEqual([
      { pageId: 'meters', fromBlockId: 'm-2', toBlockId: 'm-4' }
    ]);
    expect(widenSources([{ pageId: 'meters', toBlockId: 'm-2' }], items, PAGES)).toEqual([
      { pageId: 'meters', toBlockId: 'm-4' }
    ]);
    expect(widenSources([{ pageId: 'meters' }], items, PAGES)).toEqual([{ pageId: 'meters' }]);
  });
});

describe('lesson specs', () => {
  it('derives terms, the word band and the blocks other lessons teach', () => {
    const glossary = [
      entry('Meter list'),
      entry('Add meter', 'button'),
      entry('Serial number', 'field'),
      entry('Reports')
    ];
    const specs = lessonSpecs(
      [
        { key: 'list', teaches: ['meters#f1', 'meters#f9'], objectives: [1] },
        { key: 'add', teaches: ['meters#s1'], objectives: [2] }
      ],
      PAGES,
      CARDS,
      glossary
    );

    expect(specs.get('list')).toEqual({
      teaches: [taughtItem('meters#f1', CARDS)],
      objectives: [1],
      terms: ['Meter list'],
      words: { min: 120, max: 300 },
      mustNotCite: ['m-2', 'm-3']
    });
    expect(specs.get('add')).toMatchObject({ terms: ['Add meter', 'Serial number'], mustNotCite: ['m-1'] });
  });

  it('matches glossary names as whole terms, not inside other words', () => {
    const blocks: CorpusBlock[] = [
      { id: 'g-0', kind: 'paragraph', text: 'Enable AutoSave to keep drafts.', headingPath: [] }
    ];
    const page = { pageId: 'meters', url: 'https://acme.com/meters', title: 'Meters', blocks } as unknown as CorpusPage;
    const card = {
      pageId: 'meters',
      type: 'how-to',
      keyFacts: [{ fact: 'AutoSave keeps drafts.', blockIds: ['g-0'] }],
      procedures: []
    } as unknown as PageCard;
    const specs = lessonSpecs(
      [{ key: 'save', teaches: ['meters#f1'], objectives: [1] }],
      new Map([[page.pageId, page]]),
      new Map([[card.pageId, card]]),
      [entry('Save'), entry('AutoSave')]
    );

    expect(specs.get('save')).toMatchObject({ terms: ['AutoSave'] });
  });

  it('marks a procedure whose card counted the page’s own numbered steps, not every block it cites', () => {
    const cards = new Map([
      [
        CARD.pageId,
        {
          ...CARD,
          procedures: [
            { title: 'Add a meter', stepCount: 2, blockIds: ['m-1', 'm-2', 'm-3'] },
            { title: 'Read a meter', stepCount: 2, blockIds: ['m-1', 'm-4'] }
          ]
        } as PageCard
      ]
    ]);
    const specs = lessonSpecs([{ key: 'add', teaches: ['meters#s1', 'meters#s2'] }], PAGES, cards, []);

    expect(specs.get('add')!.teaches.map((item) => item.stepsNumbered)).toEqual([true, false]);
  });

  it('takes whether the steps are numbered from the card when the card recorded it', () => {
    const cards = new Map([
      [
        CARD.pageId,
        {
          ...CARD,
          procedures: [
            { title: 'Add a meter', stepCount: 2, stepsNumbered: true, blockIds: ['m-1', 'm-4'] },
            { title: 'Read a meter', stepCount: 3, stepsNumbered: false, blockIds: ['m-1', 'm-2', 'm-3'] }
          ]
        } as PageCard
      ]
    ]);
    const specs = lessonSpecs([{ key: 'add', teaches: ['meters#s1', 'meters#s2'] }], PAGES, cards, []);

    expect(specs.get('add')!.teaches.map((item) => item.stepsNumbered)).toEqual([true, false]);
  });

  it('treats a lesson from a plan made before specs as teaching nothing', () => {
    expect(lessonSpecs([{ key: 'old' }], PAGES, CARDS, [])).toEqual(
      new Map([['old', { teaches: [], objectives: [], terms: [], words: { min: 120, max: 300 }, mustNotCite: [] }]])
    );
  });

  it('bands lesson length by the cited source words, within fixed bounds', () => {
    expect(wordBand(0)).toEqual({ min: 120, max: 300 });
    expect(wordBand(1000)).toEqual({ min: 350, max: 1200 });
    expect(wordBand(5000)).toEqual({ min: 500, max: 1400 });
  });
});
