import { describe, expect, it } from 'vitest';
import type { TSiteBlock, TSiteSection } from '@cio/utils/validation/site';
import { createBlock, createSection, moveNode } from '../../../utils/document-commands';
import { isHiddenOnBreakpoint, replaceColumnBlocks, resolveLayerMoveTarget } from './layer-tree';

function buildDocument() {
  const first = createBlock('heading');
  const second = createBlock('rich-text');
  const third = createBlock('image');
  const sectionA = createSection(2, [first, second]);
  const sectionB = createSection(1, [third]);

  return {
    first,
    second,
    third,
    sectionA,
    sectionB,
    document: { version: 1 as const, sections: [sectionA, sectionB] }
  };
}

describe('resolveLayerMoveTarget', () => {
  it('uses the final position of a section in the section list', () => {
    const { sectionA, sectionB, document } = buildDocument();
    const target = resolveLayerMoveTarget({ kind: 'sections' }, [sectionB.id, sectionA.id], sectionA.id);

    expect(target).toEqual({ sectionIndex: 1 });
    expect(moveNode(document, sectionA.id, target!).sections.map((section) => section.id)).toEqual([
      sectionB.id,
      sectionA.id
    ]);
  });

  it('uses the final position of a block inside its column', () => {
    const { first, second, sectionA, document } = buildDocument();
    const columnId = sectionA.columns[0].id;
    const target = resolveLayerMoveTarget({ kind: 'column', columnId }, [second.id, first.id], first.id);

    expect(target).toEqual({ columnId, index: 1 });

    const moved = moveNode(document, first.id, target!);

    expect(moved.sections[0].columns[0].blocks.map((block) => block.id)).toEqual([second.id, first.id]);
  });

  it('reparents a block into another column', () => {
    const { first, third, sectionA, sectionB, document } = buildDocument();
    const columnId = sectionB.columns[0].id;
    const target = resolveLayerMoveTarget({ kind: 'column', columnId }, [first.id, third.id], first.id);

    expect(target).toEqual({ columnId, index: 0 });

    const moved = moveNode(document, first.id, target!);

    expect(moved.sections[1].columns[0].blocks.map((block) => block.id)).toEqual([first.id, third.id]);
    expect(moved.sections[0].id).toBe(sectionA.id);
  });

  it('returns null for the zone the row was dragged out of', () => {
    const { second, first, sectionA } = buildDocument();

    expect(
      resolveLayerMoveTarget({ kind: 'column', columnId: sectionA.columns[0].id }, [second.id], first.id)
    ).toBeNull();
  });
});

describe('replaceColumnBlocks', () => {
  it('replaces only the matching column and keeps other nodes by reference', () => {
    const { first, third, sectionA, sectionB } = buildDocument();
    const sections: TSiteSection[] = [sectionA, sectionB];
    const blocks: TSiteBlock[] = [third];
    const next = replaceColumnBlocks(sections, sectionA.columns[0].id, blocks);

    expect(next[0].columns[0].blocks).toEqual([third]);
    expect(next[0].columns[1]).toBe(sectionA.columns[1]);
    expect(next[1]).toBe(sectionB);
    expect(sectionA.columns[0].blocks).toEqual([first, expect.anything()]);
  });
});

describe('isHiddenOnBreakpoint', () => {
  it('reads the flag for the requested breakpoint only', () => {
    expect(isHiddenOnBreakpoint({ hidden: { mobile: true } }, 'mobile')).toBe(true);
    expect(isHiddenOnBreakpoint({ hidden: { mobile: true } }, 'desktop')).toBe(false);
    expect(isHiddenOnBreakpoint({}, 'desktop')).toBe(false);
  });
});
