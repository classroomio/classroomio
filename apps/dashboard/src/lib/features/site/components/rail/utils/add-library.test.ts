import { describe, expect, it } from 'vitest';
import { buildLibraryGroups, type LibraryBlockSource } from './add-library';

const blocks: LibraryBlockSource[] = [
  { type: 'heading', category: 'basic', plan: 'basic', icon: 'file-text', label: 'site.block.heading.name' },
  { type: 'hero', category: 'marketing', plan: 'paid', icon: 'rocket', label: 'site.block.hero.name' },
  { type: 'course-grid', category: 'academy', plan: 'basic', icon: 'book-open', label: 'site.block.course-grid.name' },
  { type: 'posts', category: 'academy', plan: 'basic', icon: 'file-text', label: 'site.block.posts.name' },
  {
    type: 'course-hero',
    category: 'course-template',
    plan: 'basic',
    icon: 'rocket',
    label: 'site.block.course-hero.name'
  }
];

const names: Record<string, string> = {
  'site.block.heading.name': 'Heading',
  'site.block.hero.name': 'Hero',
  'site.block.course-grid.name': 'Course grid',
  'site.block.posts.name': 'Posts',
  'site.block.course-hero.name': 'Course hero'
};

function build(overrides: Partial<Parameters<typeof buildLibraryGroups>[0]> = {}) {
  return buildLibraryGroups({
    blocks,
    query: '',
    showCourseTemplateBlocks: false,
    isPaid: false,
    translate: (key, values) => (values ? `${key}:${values.count}` : key),
    translateBlockName: (label) => names[label],
    ...overrides
  });
}

describe('buildLibraryGroups', () => {
  it('lists layout first, then categories in order, without posts and course template blocks', () => {
    const groups = build();

    expect(groups.map((group) => group.id)).toEqual(['layout', 'basic', 'marketing', 'academy']);
    expect(groups[0].tiles.map((tile) => tile.name)).toEqual([
      'site.rail.add.layout.section',
      'site.rail.add.layout.columns:2',
      'site.rail.add.layout.columns:3',
      'site.rail.add.layout.columns:4'
    ]);
    expect(groups[3].tiles.map((tile) => tile.name)).toEqual(['Course grid']);
  });

  it('adds the course template group only when asked', () => {
    const groups = build({ showCourseTemplateBlocks: true });

    expect(groups.at(-1)?.id).toBe('course-template');
  });

  it('locks paid blocks until the site is on a paid plan', () => {
    const marketing = build().find((group) => group.id === 'marketing');
    const unlocked = build({ isPaid: true }).find((group) => group.id === 'marketing');

    expect(marketing?.tiles[0]).toMatchObject({ kind: 'block', isLocked: true });
    expect(unlocked?.tiles[0]).toMatchObject({ kind: 'block', isLocked: false });
  });

  it('filters tiles by name and drops empty groups', () => {
    const groups = build({ query: ' HER ' });

    expect(groups.map((group) => group.id)).toEqual(['marketing']);
  });

  it('returns no groups when nothing matches', () => {
    expect(build({ query: 'zzz' })).toEqual([]);
  });
});
