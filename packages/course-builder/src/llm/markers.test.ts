import { describe, expect, it } from 'vitest';

import { parseMarkers, renderContent, renderParts, sourcesOf } from './markers';
import type { SourceDocument } from './types';

const SOURCES: SourceDocument[] = [
  {
    title: 'Meters',
    url: 'https://acme.com/meters',
    blocks: ['A meter reports every 15 minutes.', 'Open Settings.', 'Choose Add meter.']
  },
  { title: 'Alerts', url: 'https://acme.com/alerts', blocks: ['Alerts fire on thresholds.', 'Set one per meter.'] }
];

describe('block-id markers', () => {
  it('shows each source as numbered blocks, numbered across sources parts in order', () => {
    const content = [
      { type: 'text' as const, text: 'Course' },
      { type: 'sources' as const, sources: [SOURCES[0]] },
      { type: 'sources' as const, sources: [SOURCES[1]] }
    ];

    expect(renderContent(content)).toBe(
      [
        'Course',
        '<source n="1" title="Meters" url="https://acme.com/meters">\n[1.1] A meter reports every 15 minutes.\n[1.2] Open Settings.\n[1.3] Choose Add meter.\n</source>',
        '<source n="2" title="Alerts" url="https://acme.com/alerts">\n[2.1] Alerts fire on thresholds.\n[2.2] Set one per meter.\n</source>'
      ].join('\n\n')
    );
    expect(sourcesOf(content)).toEqual(SOURCES);
  });

  it('keeps the parts apart, each text part with its cache flag, for a host that caches part by part', () => {
    expect(
      renderParts([
        { type: 'text', text: 'Course', cache: true },
        { type: 'sources', sources: [SOURCES[1]] },
        { type: 'text', text: 'Outline' }
      ])
    ).toEqual([
      { text: 'Course', cache: true },
      {
        text: '<source n="1" title="Alerts" url="https://acme.com/alerts">\n[1.1] Alerts fire on thresholds.\n[1.2] Set one per meter.\n</source>',
        cache: false
      },
      { text: 'Outline', cache: false }
    ]);
  });

  it('turns single ids, ranges and several markers into spans and strips them from the text', () => {
    const parsed = parseMarkers(
      'A meter reports every 15 minutes. [1.1] To add one, open Settings and choose Add meter [1.2-1.3]. Alerts fire on thresholds [2.1][1.1].',
      SOURCES
    );

    expect(parsed.parts).toEqual([
      {
        text: 'A meter reports every 15 minutes.',
        citations: [{ sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }]
      },
      {
        text: ' To add one, open Settings and choose Add meter.',
        citations: [{ sourceIndex: 0, startBlockIndex: 1, endBlockIndex: 3 }]
      },
      {
        text: ' Alerts fire on thresholds.',
        citations: [
          { sourceIndex: 1, startBlockIndex: 0, endBlockIndex: 1 },
          { sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }
        ]
      }
    ]);
    expect(parsed).toMatchObject({ markers: 4, markerErrors: 0 });
  });

  it('accepts a range written with the source once, a reversed range and ids separated by commas', () => {
    const parsed = parseMarkers('Steps [1.3-2]. Both [1.1, 2.2].', SOURCES);

    expect(parsed.parts.map((part) => part.citations)).toEqual([
      [{ sourceIndex: 0, startBlockIndex: 1, endBlockIndex: 3 }],
      [
        { sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 },
        { sourceIndex: 1, startBlockIndex: 1, endBlockIndex: 2 }
      ]
    ]);
  });

  it('drops and counts ids that name no shown block or cross sources, keeping the rest of the marker', () => {
    const parsed = parseMarkers('One [3.1]. Two [1.9][1.1]. Three [1.2-2.1].', SOURCES);

    expect(parsed.parts.map((part) => [part.text, part.citations.length])).toEqual([
      ['One.', 0],
      [' Two.', 1],
      [' Three.', 0]
    ]);
    expect(parsed).toMatchObject({ markers: 1, markerErrors: 3 });
  });

  it('reads markers inside list items and callouts, and drops a marker on a heading', () => {
    const parsed = parseMarkers(
      '### Add a meter [1.2]\n\n1. Open Settings. [1.2]\n2. Choose Add meter. [1.3]\n\n> Tip: Meters report every 15 minutes. [1.1]',
      SOURCES
    );

    expect(parsed.parts).toEqual([
      { text: '### Add a meter', citations: [] },
      { text: '\n\n1. Open Settings.', citations: [{ sourceIndex: 0, startBlockIndex: 1, endBlockIndex: 2 }] },
      { text: '\n2. Choose Add meter.', citations: [{ sourceIndex: 0, startBlockIndex: 2, endBlockIndex: 3 }] },
      {
        text: '\n\n> Tip: Meters report every 15 minutes.',
        citations: [{ sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }]
      }
    ]);
    expect(parsed).toMatchObject({ markers: 3, markerErrors: 1 });
  });

  it('keeps text without markers as one uncited part', () => {
    expect(parseMarkers('## Lesson: what\n\nNo citations here.', SOURCES)).toEqual({
      parts: [{ text: '## Lesson: what\n\nNo citations here.', citations: [] }],
      markers: 0,
      markerErrors: 0
    });
  });
});
