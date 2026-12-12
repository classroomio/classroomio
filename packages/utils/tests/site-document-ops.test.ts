import { describe, expect, it } from 'vitest';

import {
  buildSiteBlockNode,
  findSiteBlock,
  insertSiteBlocks,
  patchSiteBlock,
  removeSiteBlock,
  withGeneratedItemIds
} from '../src/site-builder';
import { SITE_DOCUMENT_VERSION, ZSiteBlock, ZSitePageDocument, type TSiteBlock } from '../src/validation/site';

function idFactory() {
  let sequence = 0;

  return () => `id-${++sequence}`;
}

function heading(createId: () => string, title: string): TSiteBlock {
  return ZSiteBlock.parse(buildSiteBlockNode({ type: 'heading', props: { title } }, createId));
}

describe('withGeneratedItemIds', () => {
  it('adds an id to array items that lack one and keeps existing ids', () => {
    const createId = idFactory();
    const result = withGeneratedItemIds({ items: [{ label: 'a' }, { id: 'keep', label: 'b' }], title: 'x' }, createId);

    expect(result).toEqual({
      items: [
        { id: 'id-1', label: 'a' },
        { id: 'keep', label: 'b' }
      ],
      title: 'x'
    });
  });

  it('turns a hero with ids-free buttons into a valid block', () => {
    const createId = idFactory();
    const node = buildSiteBlockNode(
      {
        type: 'hero',
        props: { title: 'Hi', buttons: [{ label: 'Go', link: { kind: 'page', value: 'courses' } }] }
      },
      createId
    );

    expect(ZSiteBlock.safeParse(node).success).toBe(true);
  });
});

describe('document operations', () => {
  const emptyDocument = { version: SITE_DOCUMENT_VERSION, sections: [] };

  it('wraps each inserted block in its own section at the index', () => {
    const createId = idFactory();
    const first = insertSiteBlocks(emptyDocument, [heading(createId, 'one')], { kind: 'section' }, createId)!;
    const second = insertSiteBlocks(
      first,
      [heading(createId, 'two'), heading(createId, 'three')],
      { kind: 'section', index: 0, background: 'dark', paddingY: 'none', width: 'full' },
      createId
    )!;

    expect(second.sections.map((section) => section.columns[0]!.blocks[0]!.props)).toEqual([
      { title: 'two', level: 2, size: 'lg', align: 'left' },
      { title: 'three', level: 2, size: 'lg', align: 'left' },
      { title: 'one', level: 2, size: 'lg', align: 'left' }
    ]);
    expect(second.sections[0]!.style).toEqual({ background: 'dark', paddingY: { desktop: 'none' }, width: 'full' });
    expect(ZSitePageDocument.safeParse(second).success).toBe(true);
  });

  it('inserts into an existing column and reports a missing column', () => {
    const createId = idFactory();
    const base = insertSiteBlocks(emptyDocument, [heading(createId, 'one')], { kind: 'section' }, createId)!;
    const columnId = base.sections[0]!.columns[0]!.id;
    const inserted = insertSiteBlocks(
      base,
      [heading(createId, 'two')],
      { kind: 'column', columnId, index: 0 },
      createId
    )!;

    expect(inserted.sections[0]!.columns[0]!.blocks.map((block) => (block.props as { title: string }).title)).toEqual([
      'two',
      'one'
    ]);
    expect(insertSiteBlocks(base, [heading(createId, 'x')], { kind: 'column', columnId: 'nope' }, createId)).toBeNull();
  });

  it('merges props, and null removes a prop', () => {
    const createId = idFactory();
    const base = insertSiteBlocks(
      emptyDocument,
      [ZSiteBlock.parse(buildSiteBlockNode({ type: 'heading', props: { title: 'Old', subtitle: 'Sub' } }, createId))],
      { kind: 'section' },
      createId
    )!;
    const blockId = base.sections[0]!.columns[0]!.blocks[0]!.id;
    const patched = patchSiteBlock(base, blockId, { props: { title: 'New', subtitle: null } }, createId)!;

    expect(patched.block.props).toMatchObject({ title: 'New' });
    expect(patched.block.props).not.toHaveProperty('subtitle');
    expect(patchSiteBlock(base, 'nope', { props: {} }, createId)).toBeNull();
  });

  it('removes a block and prunes the section it leaves empty', () => {
    const createId = idFactory();
    const base = insertSiteBlocks(
      emptyDocument,
      [heading(createId, 'one'), heading(createId, 'two')],
      { kind: 'section' },
      createId
    )!;
    const blockId = base.sections[0]!.columns[0]!.blocks[0]!.id;
    const removed = removeSiteBlock(base, blockId)!;

    expect(removed.sections).toHaveLength(1);
    expect(findSiteBlock(removed, blockId)).toBeNull();
    expect(removeSiteBlock(base, 'nope')).toBeNull();
  });

  it('keeps a section that still has other blocks', () => {
    const createId = idFactory();
    const base = insertSiteBlocks(emptyDocument, [heading(createId, 'one')], { kind: 'section' }, createId)!;
    const columnId = base.sections[0]!.columns[0]!.id;
    const withTwo = insertSiteBlocks(base, [heading(createId, 'two')], { kind: 'column', columnId }, createId)!;
    const removed = removeSiteBlock(withTwo, withTwo.sections[0]!.columns[0]!.blocks[0]!.id)!;

    expect(removed.sections).toHaveLength(1);
    expect(removed.sections[0]!.columns[0]!.blocks).toHaveLength(1);
  });
});
