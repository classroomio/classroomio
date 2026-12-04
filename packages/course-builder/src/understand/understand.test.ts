import { describe, expect, it } from 'vitest';
import type * as z from 'zod/v4';
import type { CorpusBlock, CorpusPage } from '../corpus/types';
import {
  BudgetExceededError,
  ModelRefusalError,
  ModelSchemaError,
  ModelTruncatedError,
  type LlmRequest
} from '../llm/types';
import type { StructuredCaller } from '../verify/types';
import { addAliases, buildGlossary, type GlossaryEntry } from './glossary';
import {
  CARD_SYSTEM,
  CARD_TYPES,
  isPromotionalType,
  pageCard,
  pageCards,
  splitPage,
  type CardDraft,
  type PageCard
} from './page-card';
import { ConcurrencyLimiter } from './card-limiter';

function block(id: string, kind: CorpusBlock['kind'], text: string, extra: Partial<CorpusBlock> = {}): CorpusBlock {
  return { id, kind, text, headingPath: [], ...extra };
}

function corpusPage(pageId: string, blocks: CorpusBlock[]): CorpusPage {
  return {
    pageId,
    url: `https://acme.com/docs/${pageId}`,
    title: `Page ${pageId}`,
    path: ['Docs'],
    order: 0,
    contentHash: pageId,
    blocks,
    wordCount: 100,
    excluded: null,
    referenceOnly: false
  };
}

const METERS = corpusPage('meters', [
  block('m-0', 'heading', 'Add a meter'),
  block('m-1', 'paragraph', 'A meter reports a reading every 15 minutes to the Meters screen.'),
  block('m-2', 'step', 'Open Settings.', { stepNumber: 1 }),
  block('m-3', 'step', 'Choose Add meter.', { stepNumber: 2 }),
  block('m-4', 'image', 'The Meters screen', { imageUrl: 'https://acme.com/m.png' })
]);

function draft(overrides: Partial<CardDraft> = {}): CardDraft {
  return {
    type: 'how-to',
    audience: ['Facility manager'],
    level: 'beginner',
    summary: 'How to add a meter. Meters report every 15 minutes.',
    keyFacts: [],
    procedures: [],
    names: [],
    prerequisites: [],
    freshness: { looksObsolete: false, clues: [] },
    ...overrides
  };
}

function fakeCaller(answer: (request: LlmRequest) => unknown): StructuredCaller & { calls: LlmRequest[] } {
  const calls: LlmRequest[] = [];

  return {
    calls,
    async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
      calls.push(request);

      return request.schema.parse(await answer(request)) as z.infer<Schema>;
    }
  };
}

function promptOf(request: LlmRequest): string {
  const first = request.content[0];

  return first.type === 'text' ? first.text : '';
}

describe('page cards', () => {
  it('cites block ids in the prompt and keeps only what the page supports', async () => {
    const caller = fakeCaller(() =>
      draft({
        keyFacts: [
          { fact: 'Meters report every 15 minutes.', blockIds: ['m-1', 'm-9'] },
          { fact: 'Meters cost nothing.', blockIds: ['m-9'] }
        ],
        procedures: [{ title: 'Add a meter', blockIds: ['m-2', 'm-3'] }],
        names: [
          { name: 'add meter', kind: 'button' },
          { name: 'Meters', kind: 'screen' },
          { name: 'Billing', kind: 'screen' }
        ]
      })
    );

    const card = await pageCard(caller, METERS);

    expect(caller.calls[0].role).toBe('card');
    expect(caller.calls[0].system).toBe(CARD_SYSTEM);
    expect(promptOf(caller.calls[0])).toContain('[m-2] (step) Open Settings.');
    expect(card.keyFacts).toEqual([{ fact: 'Meters report every 15 minutes.', blockIds: ['m-1'] }]);
    expect(card.procedures).toEqual([
      { title: 'Add a meter', stepCount: 2, stepsNumbered: true, blockIds: ['m-2', 'm-3'] }
    ]);
    expect(card.names).toEqual([
      { name: 'Add meter', kind: 'button' },
      { name: 'Meters', kind: 'screen' }
    ]);
    expect(card.media).toEqual({ screenshots: 1, videos: 0 });
    expect(card.dropped).toEqual({ facts: 1, procedures: 0, names: 1 });
  });

  it('counts the steps a page numbers in titles, not the title and the paragraph of each', async () => {
    const page = corpusPage('verify', [
      block('v-0', 'paragraph', '1. Ask for verification'),
      block('v-1', 'paragraph', 'Open Ask Nexor AI and write "verify my business".'),
      block('v-2', 'paragraph', '2. Attach your documents'),
      block('v-3', 'paragraph', 'Attach the files in the chat.'),
      block('v-4', 'paragraph', 'Step 3: Confirm the submission'),
      block('v-5', 'paragraph', 'It sends nothing until you say yes.'),
      block('v-6', 'paragraph', 'Reviews take 3.5 hours on average.'),
      block('v-7', 'paragraph', 'Ask again later to see the status.')
    ]);
    const caller = fakeCaller(() =>
      draft({
        procedures: [
          { title: 'Verify your business', blockIds: ['v-0', 'v-1', 'v-2', 'v-3', 'v-4', 'v-5'] },
          { title: 'Check the result', blockIds: ['v-6', 'v-7'] },
          { title: 'Start verifying', blockIds: ['v-0', 'v-2'] }
        ]
      })
    );

    const card = await pageCard(caller, page);

    expect(card.procedures.map((procedure) => procedure.stepCount)).toEqual([3, 2, 2]);
    expect(card.procedures.map((procedure) => procedure.stepsNumbered)).toEqual([true, false, true]);
  });

  it('keeps a name only where the page has it as a whole name', async () => {
    const page = corpusPage('settings', [block('s-0', 'paragraph', 'Open Settings, then Café\u0301s.')]);
    const caller = fakeCaller(() =>
      draft({
        names: [
          { name: 'Set', kind: 'button' },
          { name: 'settings', kind: 'menu' },
          { name: 'Café', kind: 'screen' }
        ]
      })
    );

    const card = await pageCard(caller, page);

    expect(card.names).toEqual([{ name: 'Settings', kind: 'menu' }]);
    expect(card.dropped.names).toBe(2);
  });

  it('splits a long page into parts that start at headings and keep every block in order', async () => {
    const paragraph = 'Readings arrive from every meter and are stored for two years. '.repeat(40);
    const blocks = [0, 1, 2, 3].flatMap((index) => [
      block(`h-${index}`, 'heading', `Topic ${index}`),
      block(`p-${index}`, 'paragraph', paragraph)
    ]);
    const parts = splitPage(blocks, 6_000);

    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part[0].kind === 'heading')).toBe(true);
    expect(parts.flat()).toEqual(blocks);
  });

  it('marks a split page obsolete when any part looks obsolete, and keeps the first part classification', async () => {
    const paragraph = 'x'.repeat(30_000);
    const blocks = [
      block('a', 'heading', 'Start'),
      block('b', 'paragraph', paragraph),
      block('c', 'heading', 'Legacy settings'),
      block('d', 'paragraph', paragraph)
    ];
    const caller = fakeCaller((request) =>
      promptOf(request).includes('part="1 of 2"')
        ? draft({ type: 'concept' })
        : draft({ type: 'reference', freshness: { looksObsolete: true, clues: ['Legacy settings'] } })
    );

    const card = await pageCard(caller, corpusPage('split', blocks));

    expect(card.parts).toBe(2);
    expect(card.type).toBe('concept');
    expect(card.freshness).toEqual({ looksObsolete: true, clues: ['Legacy settings'] });
  });

  it('runs at most `concurrency` cards at once, retries a failure once, and records pages that still fail', async () => {
    const pages = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) =>
      corpusPage(id, [block(`${id}-0`, 'paragraph', `Page ${id} text.`)])
    );
    const attempts = new Map<string, number>();
    let inFlight = 0;
    let mostInFlight = 0;
    const caller = fakeCaller(async (request) => {
      const pageId = promptOf(request).match(/title="Page (\w)"/)![1];
      attempts.set(pageId, (attempts.get(pageId) ?? 0) + 1);
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      if (pageId === 'b' && attempts.get(pageId) === 1) throw new Error('schema mismatch');
      if (pageId === 'c') throw new Error('schema mismatch');
      if (pageId === 'd') throw new ModelRefusalError('card', null);

      return draft();
    });
    const seen: string[] = [];

    const run = await pageCards(caller, pages, { concurrency: 2, onCard: (card) => seen.push(card.pageId) });

    expect(mostInFlight).toBe(2);
    expect([...run.cards.keys()].sort()).toEqual(['a', 'b', 'e', 'f']);
    expect(seen.sort()).toEqual(['a', 'b', 'e', 'f']);
    expect(run.failures.map((failure) => failure.pageId).sort()).toEqual(['c', 'd']);
    expect(attempts.get('c')).toBe(2);
    expect(attempts.get('d')).toBe(1);
  });
});

function card(pageId: string, names: PageCard['names']): PageCard {
  return {
    ...draft(),
    pageId,
    procedures: [],
    names,
    media: { screenshots: 0, videos: 0 },
    parts: 1,
    dropped: { facts: 0, procedures: 0, names: 0 }
  };
}

describe('page types for product pages', () => {
  it('splits marketing into explainer and promotional, and adds articles', () => {
    expect(CARD_TYPES).toEqual(expect.arrayContaining(['explainer', 'promotional', 'article']));
    expect(CARD_TYPES).not.toContain('marketing');
    expect(isPromotionalType('promotional')).toBe(true);
    expect(isPromotionalType('marketing')).toBe(true);
    expect(isPromotionalType('explainer')).toBe(false);
  });

  it('tells the card writer never to make prices, customer counts or superlatives key facts', () => {
    expect(CARD_SYSTEM).toContain('"promotional"');
    expect(CARD_SYSTEM).toContain('Never make a price, a discount, a customer count');
  });
});

describe('glossary', () => {
  it('groups names across pages case-insensitively and keeps the spelling most pages use', () => {
    const glossary = buildGlossary([
      card('p1', [{ name: 'Work Order', kind: 'object' }]),
      card('p2', [
        { name: 'work order', kind: 'object' },
        { name: 'Settings', kind: 'menu' }
      ]),
      card('p3', [{ name: 'work order', kind: 'screen' }])
    ]);

    expect(glossary).toEqual([
      { name: 'work order', kind: 'object', pageIds: ['p1', 'p2', 'p3'], aliases: [] },
      { name: 'Settings', kind: 'menu', pageIds: ['p2'], aliases: [] }
    ]);
  });

  const GLOSSARY: GlossaryEntry[] = [
    { name: 'Work order', kind: 'object', pageIds: ['wo'], aliases: [] },
    { name: 'Asset', kind: 'object', pageIds: ['assets'], aliases: [] },
    { name: 'Meter', kind: 'object', pageIds: ['meters'], aliases: [] }
  ];
  const PRODUCT = [
    { pageId: 'home', title: 'Acme', text: 'Plan maintenance with Smart Jobs and track every Equipment item.' }
  ];

  it('adds only aliases that cite real pages on both sides, and reports a product name given to two docs names', async () => {
    const caller = fakeCaller(() => ({
      aliases: [
        { productName: 'Smart Jobs', productPageId: 'home', docName: 'Work order', docPageId: 'wo' },
        { productName: 'Equipment', productPageId: 'home', docName: 'Asset', docPageId: 'assets' },
        { productName: 'Equipment', productPageId: 'home', docName: 'Meter', docPageId: 'meters' },
        { productName: 'Gauges', productPageId: 'home', docName: 'Meter', docPageId: 'meters' },
        { productName: 'Work Order', productPageId: 'home', docName: 'Work order', docPageId: 'wo' },
        { productName: 'Smart Jobs', productPageId: 'home', docName: 'Work order', docPageId: 'assets' }
      ]
    }));

    const result = await addAliases(caller, GLOSSARY, PRODUCT);

    expect(result.glossary.find((entry) => entry.name === 'Work order')?.aliases).toEqual([
      { name: 'Smart Jobs', productPageId: 'home', docPageId: 'wo' }
    ]);
    expect(result.glossary.find((entry) => entry.name === 'Asset')?.aliases).toEqual([]);
    expect(result.conflicts).toEqual([{ productName: 'Equipment', docNames: ['Asset', 'Meter'] }]);
    expect(result.rejected).toBe(3);
    expect(promptOf(caller.calls[0])).toContain('<product-page id="home"');
  });

  it('matches only names that come from documentation, and asks nothing when the glossary has none', async () => {
    const caller = fakeCaller(() => ({
      aliases: [
        { productName: 'Smart Jobs', productPageId: 'home', docName: 'Work order', docPageId: 'wo' },
        { productName: 'Equipment', productPageId: 'home', docName: 'Asset', docPageId: 'assets' }
      ]
    }));

    const result = await addAliases(caller, GLOSSARY, PRODUCT, { documentationPageIds: new Set(['wo']) });
    const productOnly = await addAliases(caller, GLOSSARY, PRODUCT, { documentationPageIds: new Set() });

    expect(promptOf(caller.calls[0])).not.toContain('Asset');
    expect(result.glossary.find((entry) => entry.name === 'Work order')?.aliases).toHaveLength(1);
    expect(result.glossary.find((entry) => entry.name === 'Asset')?.aliases).toEqual([]);
    expect(caller.calls).toHaveLength(1);
    expect(productOnly.glossary).toBe(GLOSSARY);
  });

  it('reports a product name already an alias of another docs name, and repeats an existing alias harmlessly', async () => {
    const withAlias = GLOSSARY.map((entry) =>
      entry.name === 'Asset'
        ? { ...entry, aliases: [{ name: 'Equipment', productPageId: 'home', docPageId: 'assets' }] }
        : entry
    );
    const caller = fakeCaller(() => ({
      aliases: [
        { productName: 'Equipment', productPageId: 'home', docName: 'Meter', docPageId: 'meters' },
        { productName: 'Equipment', productPageId: 'home', docName: 'Asset', docPageId: 'assets' }
      ]
    }));

    const result = await addAliases(caller, withAlias, PRODUCT);

    expect(result.glossary.find((entry) => entry.name === 'Meter')?.aliases).toEqual([]);
    expect(result.glossary.find((entry) => entry.name === 'Asset')?.aliases).toHaveLength(1);
    expect(result.conflicts).toEqual([{ productName: 'Equipment', docNames: ['Asset', 'Meter'] }]);

    const repeat = await addAliases(
      fakeCaller(() => ({
        aliases: [{ productName: 'Equipment', productPageId: 'home', docName: 'Asset', docPageId: 'assets' }]
      })),
      withAlias,
      PRODUCT
    );

    expect(repeat.conflicts).toEqual([]);
    expect(repeat.glossary.find((entry) => entry.name === 'Asset')?.aliases).toHaveLength(1);
  });

  it('takes a product name only where it stands whole, never inside a word or before a combining accent', async () => {
    const caller = fakeCaller(() => ({
      aliases: [
        { productName: 'Cafe', productPageId: 'menu', docName: 'Meter', docPageId: 'meters' },
        { productName: 'Bistro', productPageId: 'menu', docName: 'Asset', docPageId: 'assets' }
      ]
    }));
    const menu = [{ pageId: 'menu', title: 'Menu', text: 'Order at the Cafe\u0301 or the Bistro.' }];

    const result = await addAliases(caller, GLOSSARY, menu);

    expect(result.glossary.find((entry) => entry.name === 'Meter')?.aliases).toEqual([]);
    expect(result.glossary.find((entry) => entry.name === 'Asset')?.aliases).toHaveLength(1);
    expect(result.rejected).toBe(1);
  });

  it('keeps the glossary without aliases when the answer runs past its token limit', async () => {
    const caller = fakeCaller(() => {
      throw new ModelTruncatedError('card');
    });

    const result = await addAliases(caller, GLOSSARY, PRODUCT);

    expect(result.glossary).toBe(GLOSSARY);
    expect(result.conflicts).toEqual([]);
  });

  it('keeps the glossary on a refused or malformed answer, but stops on a spent budget', async () => {
    for (const unusable of [new ModelRefusalError('card', null), new ModelSchemaError('card')]) {
      const result = await addAliases(
        fakeCaller(() => {
          throw unusable;
        }),
        GLOSSARY,
        PRODUCT
      );

      expect(result.glossary).toBe(GLOSSARY);
    }

    const spent = addAliases(
      fakeCaller(() => {
        throw new BudgetExceededError('card', 1);
      }),
      GLOSSARY,
      PRODUCT
    );

    await expect(spent).rejects.toBeInstanceOf(BudgetExceededError);
  });

  it('makes no request without product pages', async () => {
    const caller = fakeCaller(() => ({ aliases: [] }));

    const result = await addAliases(caller, GLOSSARY, []);

    expect(caller.calls).toHaveLength(0);
    expect(result.glossary).toBe(GLOSSARY);
  });
});

describe('ConcurrencyLimiter', () => {
  it('refuses a limit that could never start a task', () => {
    expect(() => new ConcurrencyLimiter(0)).toThrow(RangeError);
    expect(() => new ConcurrencyLimiter(1.5)).toThrow(RangeError);
    expect(new ConcurrencyLimiter(2).limit).toBe(2);
  });

  it('rejects a waiting task with the abort reason and drops it from the queue', async () => {
    const limiter = new ConcurrencyLimiter(1);
    let releaseFirst = () => {};
    const first = limiter.run(() => new Promise<string>((resolve) => (releaseFirst = () => resolve('first'))));
    const controller = new AbortController();
    let abortedRan = false;
    const aborted = limiter.run(async () => {
      abortedRan = true;
    }, controller.signal);
    const reason = new Error('stopped');

    controller.abort(reason);

    await expect(aborted).rejects.toBe(reason);
    const third = limiter.run(async () => 'third');
    releaseFirst();
    await expect(first).resolves.toBe('first');
    await expect(third).resolves.toBe('third');
    expect(abortedRan).toBe(false);
  });

  it('rejects at once when the signal is already aborted', async () => {
    const limiter = new ConcurrencyLimiter(1);
    const reason = new Error('already stopped');
    let ran = false;

    await expect(
      limiter.run(async () => {
        ran = true;
      }, AbortSignal.abort(reason))
    ).rejects.toBe(reason);
    expect(ran).toBe(false);
    await expect(limiter.run(async () => 'free')).resolves.toBe('free');
  });
});

function glossaryFakeCaller(answer: () => unknown): StructuredCaller & { calls: LlmRequest[] } {
  const calls: LlmRequest[] = [];

  return {
    calls,
    async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
      calls.push(request);

      return request.schema.parse(answer()) as z.infer<Schema>;
    }
  };
}

const GLOSSARY_PRODUCT = [{ pageId: 'home', title: 'Acme', text: 'Track every equipment item in one place.' }];

describe('addAliases', () => {
  it('confirms a product name only where the page has it as a whole name, in the page spelling', async () => {
    const glossary: GlossaryEntry[] = [
      { name: 'Asset', kind: 'object', pageIds: ['assets'], aliases: [] },
      { name: 'Meter', kind: 'object', pageIds: ['meters'], aliases: [] }
    ];
    const caller = glossaryFakeCaller(() => ({
      aliases: [
        { productName: 'Equipment', productPageId: 'home', docName: 'Asset', docPageId: 'assets' },
        { productName: 'Equip', productPageId: 'home', docName: 'Meter', docPageId: 'meters' }
      ]
    }));

    const result = await addAliases(caller, glossary, GLOSSARY_PRODUCT);

    expect(result.glossary.find((entry) => entry.name === 'Asset')?.aliases).toEqual([
      { name: 'equipment', productPageId: 'home', docPageId: 'assets' }
    ]);
    expect(result.glossary.find((entry) => entry.name === 'Meter')?.aliases).toEqual([]);
    expect(result.rejected).toBe(1);
  });

  it('lists only documentation pages for an entry in the prompt', async () => {
    const glossary: GlossaryEntry[] = [
      { name: 'Asset', kind: 'object', pageIds: ['p1', 'p2', 'p3', 'docs-assets'], aliases: [] }
    ];
    const caller = glossaryFakeCaller(() => ({ aliases: [] }));

    await addAliases(caller, glossary, GLOSSARY_PRODUCT, { documentationPageIds: new Set(['docs-assets']) });

    expect(promptOf(caller.calls[0])).toContain('- Asset (object) pages: docs-assets');
  });
});

function cardBlock(id: string, kind: CorpusBlock['kind'], text: string): CorpusBlock {
  return { id, kind, text, headingPath: [] };
}

const DRAFT: CardDraft = {
  type: 'how-to',
  audience: [],
  level: 'beginner',
  summary: 'A page.',
  keyFacts: [],
  procedures: [],
  names: [],
  prerequisites: [],
  freshness: { looksObsolete: false, clues: [] }
};

function cardFakeCaller(answer: (request: LlmRequest) => Promise<unknown>): StructuredCaller {
  return {
    async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
      return request.schema.parse(await answer(request)) as z.infer<Schema>;
    }
  };
}

const cardParagraph = 'x'.repeat(30_000);
const twoPartPage = (pageId: string) =>
  corpusPage(pageId, [
    cardBlock(`${pageId}-0`, 'heading', 'Start'),
    cardBlock(`${pageId}-1`, 'paragraph', cardParagraph),
    cardBlock(`${pageId}-2`, 'heading', 'More'),
    cardBlock(`${pageId}-3`, 'paragraph', cardParagraph)
  ]);

describe('card request limits', () => {
  it('holds a shared slot for each request, so a page in two parts never exceeds the limit', async () => {
    let inFlight = 0;
    let mostInFlight = 0;
    const caller = cardFakeCaller(async () => {
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;

      return DRAFT;
    });

    const run = await pageCards(caller, [twoPartPage('a'), twoPartPage('b')], {
      concurrency: 2,
      limiter: new ConcurrencyLimiter(1)
    });

    expect(run.cards.size).toBe(2);
    expect(mostInFlight).toBe(1);
  });

  it('keeps `concurrency` requests in flight at most, counting each part of a page', async () => {
    let inFlight = 0;
    let mostInFlight = 0;
    const caller = cardFakeCaller(async () => {
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;

      return DRAFT;
    });

    const run = await pageCards(caller, [twoPartPage('a')], { concurrency: 1 });

    expect(run.cards.get('a')?.parts).toBe(2);
    expect(mostInFlight).toBe(1);
  });

  it('refuses a concurrency that is not a positive integer before sending anything', async () => {
    const caller = cardFakeCaller(async () => DRAFT);

    await expect(pageCards(caller, [twoPartPage('a')], { concurrency: Number.NaN })).rejects.toThrow(RangeError);
  });

  it('fails the run on an error from onCard without counting the stored card as failed or starting more pages', async () => {
    let requests = 0;
    const caller = cardFakeCaller(async () => {
      requests += 1;

      return DRAFT;
    });
    const broken = new Error('progress store down');

    const run = pageCards(caller, [twoPartPage('a'), twoPartPage('b')], {
      concurrency: 1,
      onCard: () => {
        throw broken;
      }
    });

    await expect(run).rejects.toBe(broken);
    expect(requests).toBe(2);
  });

  it('retries only the part that failed', async () => {
    const attempts = new Map<string, number>();
    const caller = cardFakeCaller(async (request) => {
      const part = promptOf(request).match(/part="(\d) of 2"/)![1];
      attempts.set(part, (attempts.get(part) ?? 0) + 1);
      if (part === '2' && attempts.get(part) === 1) throw new Error('schema mismatch');

      return DRAFT;
    });

    const card = await pageCard(caller, twoPartPage('a'));

    expect(card.parts).toBe(2);
    expect(Object.fromEntries(attempts)).toEqual({ '1': 1, '2': 2 });
  });
});

describe('page card failures', () => {
  it('rethrows a spent budget instead of recording a page failure, without retrying', async () => {
    const caller = fakeCaller(() => {
      throw new BudgetExceededError('card', 1);
    });
    const pages = [corpusPage('a', [block('a-0', 'paragraph', 'Page A text.')])];

    await expect(pageCards(caller, pages)).rejects.toBeInstanceOf(BudgetExceededError);
    expect(caller.calls).toHaveLength(1);
  });

  it('reports a terminal failure from one part over an ordinary failure from another', async () => {
    const caller = cardFakeCaller(async (request) => {
      if (promptOf(request).includes('Start')) throw new Error('part one down');

      throw new BudgetExceededError('card', 1);
    });

    await expect(pageCard(caller, twoPartPage('a'))).rejects.toBeInstanceOf(BudgetExceededError);
  });

  it('waits for the other page workers when one page hits a terminal error, so none runs after the run rejects', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const cards: string[] = [];
    const caller = cardFakeCaller(async (request) => {
      if (promptOf(request).includes('Page a text.')) throw new BudgetExceededError('card', 1);
      await gate;

      return DRAFT;
    });

    const run = pageCards(
      caller,
      [
        corpusPage('a', [cardBlock('a-0', 'paragraph', 'Page a text.')]),
        corpusPage('b', [cardBlock('b-0', 'paragraph', 'Page b text.')])
      ],
      { concurrency: 2, onCard: (card) => cards.push(card.pageId) }
    );
    for (let tick = 0; tick < 20; tick += 1) await Promise.resolve();

    expect(cards).toEqual([]);

    release();
    await expect(run).rejects.toBeInstanceOf(BudgetExceededError);
    await Promise.resolve();
    expect(cards).toEqual(['b']);
  });

  it('waits for every started part before reporting a page failure', async () => {
    const paragraph = 'x'.repeat(30_000);
    const page = corpusPage('split', [
      block('a', 'heading', 'Start'),
      block('b', 'paragraph', paragraph),
      block('c', 'heading', 'More'),
      block('d', 'paragraph', paragraph)
    ]);
    let releaseSecond!: () => void;
    const finished: string[] = [];
    const caller = fakeCaller(async (request) => {
      if (promptOf(request).includes('part="1 of 2"')) throw new Error('part one down');
      finished.push('two');
      await new Promise<void>((resolve) => {
        releaseSecond = resolve;
      });

      return draft();
    });

    let failed: unknown = 'pending';
    const outcome = pageCard(caller, page).then(
      () => 'ok',
      (error: unknown) => {
        failed = error;

        return 'failed';
      }
    );
    for (let tick = 0; tick < 40 && !releaseSecond!; tick += 1) await Promise.resolve();

    expect(releaseSecond!).toBeDefined();
    expect(finished).toEqual(['two']);
    expect(failed).toBe('pending');

    releaseSecond();
    expect(await outcome).toBe('failed');
    expect(failed).toMatchObject({ message: 'part one down' });
  });
});
