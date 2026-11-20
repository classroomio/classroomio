import { describe, expect, it } from 'vitest';
import type { TSiteBlockData, TSitePageDocument } from '@cio/utils/validation/site';

import { mapSiteBlockData } from './map-data';

const card = (
  id: string,
  overrides: Partial<Extract<TSiteBlockData, { kind: 'courses' }>['courses'][number]> = {}
) => ({
  id,
  slug: 'course-' + id,
  title: 'Course ' + id,
  description: 'About ' + id,
  imageUrl: null,
  type: 'LIVE_CLASS',
  cost: 0,
  currency: 'USD',
  lessonCount: 3,
  tags: [{ name: 'Data', slug: 'data' }],
  rating: null,
  reviewCount: 0,
  ...overrides
});

const block = (id: string, type: string, props: Record<string, unknown> = {}) => ({
  id,
  kind: 'block' as const,
  type,
  props
});

function documentWith(blocks: ReturnType<typeof block>[]): TSitePageDocument {
  return {
    version: 1,
    sections: [
      {
        id: 's1',
        kind: 'section',
        style: { background: 'none', paddingY: { desktop: 'md' }, width: 'contained' },
        columns: [{ id: 'c1', kind: 'column', blocks }]
      }
    ]
  } as unknown as TSitePageDocument;
}

describe('mapSiteBlockData', () => {
  it('maps course cards to renderer items', () => {
    const document = documentWith([block('grid', 'course-grid')]);
    const result = mapSiteBlockData(
      document,
      { grid: { kind: 'courses', courses: [card('1', { cost: null })] } },
      new URLSearchParams(),
      '/'
    );

    expect(result.grid?.courses?.[0]).toMatchObject({ id: '1', slug: 'course-1', cost: 0, tags: [{ slug: 'data' }] });
  });

  it('gives a featured-course block the first course', () => {
    const document = documentWith([block('feat', 'featured-course')]);
    const result = mapSiteBlockData(
      document,
      { feat: { kind: 'courses', courses: [card('1'), card('2')] } },
      new URLSearchParams(),
      '/'
    );

    expect(result.feat?.course?.id).toBe('1');
  });

  it('filters and paginates a catalogue from the query string', () => {
    const document = documentWith([block('cat', 'course-catalog', { pageSize: 6 })]);
    const courses = Array.from({ length: 14 }, (_, index) =>
      card(String(index), index % 2 === 0 ? { cost: 10 } : { cost: 0 })
    );
    const data: Record<string, TSiteBlockData> = { cat: { kind: 'courses', courses } };

    const paid = mapSiteBlockData(document, data, new URLSearchParams('pricing=paid&page=2'), '/catalog');

    expect(paid.cat?.catalog).toMatchObject({ page: 2, pageCount: 2, action: '/catalog', query: { pricing: 'paid' } });
    expect(paid.cat?.courses).toHaveLength(1);

    const searched = mapSiteBlockData(document, data, new URLSearchParams('q=course 13'), '/catalog');

    expect(searched.cat?.courses?.map((course) => course.id)).toEqual(['13']);
  });

  it('maps post cards to renderer items', () => {
    const document = documentWith([block('posts', 'posts')]);
    const result = mapSiteBlockData(
      document,
      {
        posts: {
          kind: 'posts',
          posts: [
            {
              id: 'p1',
              slug: 'hello',
              title: 'Hello',
              excerpt: null,
              cover: { url: 'https://cdn.example.com/a.png', alt: '' },
              publishedAt: '2026-11-01T10:00:00.000Z',
              authorName: 'Ada',
              readMinutes: 4,
              tags: []
            }
          ]
        }
      },
      new URLSearchParams(),
      '/'
    );

    expect(result.posts?.posts?.[0]).toEqual({
      id: 'p1',
      slug: 'hello',
      title: 'Hello',
      excerpt: undefined,
      cover: 'https://cdn.example.com/a.png',
      readMinutes: 4,
      author: 'Ada',
      date: '2026-11-01T10:00:00.000Z'
    });
  });

  it('keeps stats and ignores blocks without data', () => {
    const document = documentWith([block('stats', 'live-stats'), block('other', 'heading')]);
    const result = mapSiteBlockData(
      document,
      { stats: { kind: 'stats', stats: { learners: 5 } } },
      new URLSearchParams(),
      '/'
    );

    expect(result.stats?.stats).toEqual({ learners: 5 });
    expect(result.other).toBeUndefined();
  });

  it('reads the dashboard catalogue query names so existing course links keep filtering', () => {
    const document = documentWith([block('catalog', 'course-catalog')]);
    const cards = [
      card('1', { title: 'SQL basics', type: 'LIVE_CLASS', tags: [{ name: 'Data', slug: 'data' }] }),
      card('2', { title: 'Design', type: 'SELF_PACED', tags: [{ name: 'Art', slug: 'art' }] }),
      card('3', { title: 'Python', type: 'SELF_PACED', tags: [{ name: 'Data', slug: 'data' }] })
    ];
    const result = mapSiteBlockData(
      document,
      { catalog: { kind: 'courses', courses: cards } },
      new URLSearchParams('search=python&types=SELF_PACED,COMPLIANCE&tags=data'),
      '/courses'
    );

    expect(result.catalog?.courses?.map((course) => course.title)).toEqual(['Python']);
    expect(result.catalog?.catalog?.query).toMatchObject({ search: 'python', type: 'SELF_PACED', tag: 'data' });
  });
});
