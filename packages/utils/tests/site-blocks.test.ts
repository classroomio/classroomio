import { describe, expect, it } from 'vitest';

import {
  SITE_BLOCK_DEFINITIONS,
  SITE_BLOCK_TYPES,
  ZSiteBlock,
  isSiteBlockType,
  parseSiteBlockProps
} from '../src/validation/site';

describe('site block registry', () => {
  it('registers every block under its own key', () => {
    for (const type of SITE_BLOCK_TYPES) {
      expect(SITE_BLOCK_DEFINITIONS[type].key).toBe(type);
    }

    expect(isSiteBlockType('hero')).toBe(true);
    expect(isSiteBlockType('lesson-note')).toBe(false);
  });

  it.each(SITE_BLOCK_TYPES)('%s parses empty props to its starting props', (type) => {
    const props = parseSiteBlockProps(type, {});

    expect(props).not.toBeNull();
    expect(props).toEqual(SITE_BLOCK_DEFINITIONS[type].defaultProps);
  });

  it.each(SITE_BLOCK_TYPES)('%s validates as a block node with each of its variants', (type) => {
    const variants = SITE_BLOCK_DEFINITIONS[type].variants;
    const node = { id: 'blk', kind: 'block', type, props: {} };

    expect(ZSiteBlock.safeParse(node).success).toBe(true);

    for (const variant of variants) {
      expect(ZSiteBlock.safeParse({ ...node, variant }).success).toBe(true);
    }
  });

  it('rejects unknown props values', () => {
    expect(parseSiteBlockProps('heading', { level: 7 })).toBeNull();
    expect(parseSiteBlockProps('course-grid', { query: { source: 'type' } })).toBeNull();
    expect(parseSiteBlockProps('form', { fields: [{ id: 'f', type: 'select', label: 'Pick' }] })).toBeNull();
  });
});
