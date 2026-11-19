import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { describeSiteBlockCatalog, describeSiteBlockType } from '../src/site-builder';
import { SITE_BLOCK_DEFINITIONS, SITE_BLOCK_TYPES } from '../src/validation/site';

describe('describeSiteBlockCatalog', () => {
  const catalog = describeSiteBlockCatalog();
  const lines = catalog.split('\n');

  it('lists every registered block type once', () => {
    for (const type of SITE_BLOCK_TYPES) {
      expect(lines.filter((line) => line.startsWith(`${type} (`))).toHaveLength(1);
    }
  });

  it('names every top-level prop of every block', () => {
    for (const type of SITE_BLOCK_TYPES) {
      const line = describeSiteBlockType(type);
      const propNames = Object.keys(SITE_BLOCK_DEFINITIONS[type].propsSchema.shape);

      for (const propName of propNames) expect(line, `${type}.${propName}`).toContain(propName);
    }
  });

  it('lists variants and marks paid blocks', () => {
    expect(describeSiteBlockType('hero')).toContain('variants: split|centered|image');
    expect(describeSiteBlockType('html')).toContain('paid plan');
    expect(describeSiteBlockType('heading')).not.toContain('paid plan');
  });

  it('collapses shared shapes into named references', () => {
    expect(describeSiteBlockType('hero')).toContain('buttons: [Button]');
    expect(describeSiteBlockType('hero')).toContain('image: Image');
    expect(describeSiteBlockType('form')).toContain('redirect: Link');
    expect(catalog).toContain('Link = {kind: page|course|post|url|anchor|email|tel');
  });

  it('never prints generated item ids', () => {
    expect(describeSiteBlockType('faq')).toBe(
      'faq (marketing; variants: stack|split): eyebrow, title, subtitle, allowMultiple: boolean, items: [{question, answer, group?}]'
    );
  });

  it('stays compact enough for a tool description', () => {
    expect(catalog.length).toBeLessThan(8000);
  });

  it('is the reference embedded in the public API guide', () => {
    const guide = readFileSync(path.resolve(__dirname, '../../../apps/docs/content/docs/api/site.mdx'), 'utf8');

    expect(guide, 'run the catalog generator and paste it into apps/docs/content/docs/api/site.mdx').toContain(catalog);
  });
});
