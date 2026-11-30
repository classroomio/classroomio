import { describe, expect, it } from 'vitest';

import type { CorpusPage, Rung } from '../corpus/types';
import { courseCapacity, courseCountFor } from './capacity';

function page(words: number, rung: Rung): CorpusPage {
  return {
    pageId: `${rung}-${words}`,
    url: `https://acme.com/${rung}-${words}`,
    title: 'Page',
    path: [],
    order: 0,
    contentHash: 'hash',
    blocks: [],
    wordCount: words,
    excluded: null,
    referenceOnly: false,
    rung
  };
}

describe('courseCountFor', () => {
  it('gives one course per 3,000 teachable words, from one to four', () => {
    expect(courseCountFor([page(400, 1)], 4)).toBe(1);
    expect(courseCountFor([page(5900, 1)], 4)).toBe(1);
    expect(courseCountFor([page(6000, 1)], 4)).toBe(2);
    expect(courseCountFor([page(10_000, 1)], 4)).toBe(3);
    expect(courseCountFor([page(90_000, 1)], 4)).toBe(4);
  });

  it('never exceeds what the scope allows', () => {
    expect(courseCountFor([page(90_000, 1)], 2)).toBe(2);
    expect(courseCountFor([page(90_000, 1)], 1)).toBe(1);
  });

  it('caps material that is not documentation at two courses', () => {
    expect(courseCountFor([page(90_000, 2)], 4)).toBe(2);
    expect(courseCountFor([page(40_000, 2), page(40_000, 3)], 4)).toBe(2);
    expect(courseCountFor([page(40_000, 2), page(2000, 1)], 4)).toBe(4);
  });

  it('needs documentation words, not one documentation page, to lift the cap on product courses', () => {
    expect(courseCountFor([page(45, 1), page(25_000, 2)], 4)).toBe(2);
    expect(courseCapacity([page(45, 1), page(25_000, 2)], 4)).toEqual({
      max: 2,
      productMax: 2,
      documentationSufficient: false
    });
  });

  it('lets topic courses from articles fill up to four courses, as far as the articles’ words go', () => {
    const articles = [page(30_000, 2)];
    const mixed = [page(10_000, 2), { ...page(4000, 2), pageId: 'article' }];
    const cards = (ids: string[]) => new Map(ids.map((id) => [id, { type: 'article' }]));

    expect(courseCapacity(articles, 4, cards(['2-30000']))).toEqual({
      max: 4,
      productMax: 2,
      documentationSufficient: false
    });
    expect(courseCountFor(mixed, 4, cards(['article']))).toBe(3);
    expect(courseCountFor(articles, 4)).toBe(2);
  });

  it('plans one course even from nothing countable', () => {
    expect(courseCountFor([], 4)).toBe(1);
  });
});
