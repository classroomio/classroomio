import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CorpusBlock, CorpusPage } from '../corpus/types';
import type { SectionBrief } from '../plan/briefs';
import { pageCard } from '../understand/page-card';
import { writeSection } from '../write/section-writer';
import { RoutedClient } from './router';

const sent: unknown[] = [];
const reply: { message: Record<string, unknown> } = { message: {} };

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    beta = {
      messages: {
        stream: (params: unknown) => {
          sent.push(params);

          return { on: () => undefined, finalMessage: async () => reply.message };
        }
      }
    };
  }
}));

const USAGE = {
  input_tokens: 10,
  output_tokens: 5,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation: null,
  iterations: null
};
const URL_A = 'https://acme.com/docs/meters';

function block(id: string, kind: CorpusBlock['kind'], text: string, extra: Partial<CorpusBlock> = {}): CorpusBlock {
  return { id, kind, text, headingPath: [], ...extra };
}

const BLOCKS: CorpusBlock[] = [
  block('m-0', 'paragraph', 'A meter reports a reading every 15 minutes.'),
  block('m-1', 'step', 'Open Settings.', { stepNumber: 1 }),
  block('m-2', 'image', 'Settings menu', { imageUrl: 'https://acme.com/img/settings.png' }),
  block('m-3', 'step', 'Choose Add meter.', { stepNumber: 2 })
];

const BRIEF: SectionBrief = {
  courseKey: 'meters',
  courseTitle: 'Meters',
  section: { key: 'add', title: 'Adding meters', objectives: [{ text: 'Add a meter', bloom: 'apply' }] },
  lessons: [
    {
      key: 'how',
      title: 'Add a meter',
      sources: [{ pageId: 'meters', url: URL_A, title: 'Add a meter', contentHash: 'hash-a', blocks: BLOCKS }]
    }
  ],
  siblingTitles: ['Reports'],
  glossary: [{ name: 'Add meter', kind: 'button', pageIds: ['meters'], aliases: [] }]
};

const PAGE: CorpusPage = {
  pageId: 'meters',
  url: URL_A,
  title: 'Add a meter',
  path: ['Setup', 'Meters'],
  order: 0,
  locale: 'en',
  updatedAt: null,
  contentHash: 'hash-a',
  readVia: 'html',
  blocks: BLOCKS,
  wordCount: 20,
  excluded: null
} as unknown as CorpusPage;

beforeEach(() => {
  sent.length = 0;
});

const CONTEXT = {
  courseTitle: 'Meters',
  audience: 'Admins',
  outcomes: ['Add meters'],
  glossary: BRIEF.glossary,
  fetchedAt: 'now'
};

describe('the Anthropic request body', () => {
  it('stays byte for byte the same for a lesson written with block-id markers, the default writer', async () => {
    reply.message = {
      model: 'claude-haiku-5-5',
      stop_reason: 'end_turn',
      usage: USAGE,
      content: [{ type: 'text', text: '## Lesson: how\n\nOpen Settings. [1.2]' }]
    };
    const client = new RoutedClient({ apiKey: 'test' });

    const written = await writeSection(client, CONTEXT, BRIEF);

    expect(JSON.stringify(sent[0])).toMatchSnapshot();
    expect(written.lessons[0].blocks[0]).toMatchObject({ type: 'text', citations: [{ blockIds: ['m-1'] }] });
  });

  it('stays byte for byte the same for a structured card request', async () => {
    reply.message = {
      model: 'claude-haiku-5-5',
      stop_reason: 'end_turn',
      usage: USAGE,
      content: [],
      parsed_output: {
        type: 'how-to',
        audience: [],
        level: 'beginner',
        summary: 'Adding a meter.',
        keyFacts: [],
        procedures: [],
        names: [],
        prerequisites: [],
        freshness: { looksObsolete: false, clues: [] }
      }
    };
    const client = new RoutedClient({ apiKey: 'test' });

    await pageCard(client, PAGE);

    expect(JSON.stringify(sent[0])).toMatchSnapshot();
  });
});
