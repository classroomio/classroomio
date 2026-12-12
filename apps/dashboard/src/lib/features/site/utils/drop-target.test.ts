import { describe, expect, it } from 'vitest';
import type { TSitePageDocument } from '@cio/utils/validation/site';
import { createBlock, createSection } from './document-commands';
import { computeDropTarget, toMoveTarget, type DropNodeRect } from './drop-target';

function layout() {
  const first = createBlock('heading');
  const second = createBlock('rich-text');
  const section = createSection(1, [first, second]);
  const empty = createSection(2);
  const document: TSitePageDocument = { version: 1, sections: [section, empty] };
  const rects: DropNodeRect[] = [
    { id: section.id, kind: 'section', top: 0, bottom: 200, left: 0, right: 100 },
    { id: section.columns[0].id, kind: 'column', top: 0, bottom: 200, left: 0, right: 100 },
    { id: first.id, kind: 'block', top: 0, bottom: 80, left: 0, right: 100 },
    { id: second.id, kind: 'block', top: 100, bottom: 180, left: 0, right: 100 },
    { id: empty.id, kind: 'section', top: 200, bottom: 300, left: 0, right: 100 },
    { id: empty.columns[0].id, kind: 'column', top: 200, bottom: 300, left: 0, right: 50 },
    { id: empty.columns[1].id, kind: 'column', top: 200, bottom: 300, left: 50, right: 100 }
  ];

  return { document, rects, first, second, section, empty };
}

describe('computeDropTarget', () => {
  it('inserts before a block when the pointer is in its upper half', () => {
    const { document, rects, section } = layout();
    const result = computeDropTarget(document, rects, { x: 10, y: 10 }, 'block');

    expect(result?.target).toEqual({ columnId: section.columns[0].id, index: 0 });
    expect(result?.indicator.top).toBe(0);
  });

  it('inserts after a block when the pointer is in its lower half', () => {
    const { document, rects, section } = layout();
    const result = computeDropTarget(document, rects, { x: 10, y: 170 }, 'block');

    expect(result?.target).toEqual({ columnId: section.columns[0].id, index: 2 });
    expect(result?.indicator.top).toBe(180);
  });

  it('drops between two blocks into the gap of a column', () => {
    const { document, rects, section } = layout();
    const result = computeDropTarget(document, rects, { x: 10, y: 90 }, 'block');

    expect(result?.target).toEqual({ columnId: section.columns[0].id, index: 1 });
  });

  it('drops into an empty column', () => {
    const { document, rects, empty } = layout();
    const result = computeDropTarget(document, rects, { x: 75, y: 250 }, 'block');

    expect(result?.target).toEqual({ columnId: empty.columns[1].id, index: 0 });
  });

  it('places sections between sections', () => {
    const { document, rects } = layout();

    expect(computeDropTarget(document, rects, { x: 10, y: 20 }, 'section')?.target).toEqual({ sectionIndex: 0 });
    expect(computeDropTarget(document, rects, { x: 10, y: 190 }, 'section')?.target).toEqual({ sectionIndex: 1 });
    expect(computeDropTarget(document, rects, { x: 10, y: 290 }, 'section')?.target).toEqual({ sectionIndex: 2 });
  });

  it('falls back to a section boundary when the pointer is outside every column', () => {
    const { document, rects } = layout();

    expect(computeDropTarget(document, rects, { x: 500, y: 400 }, 'block')?.target).toEqual({ sectionIndex: 2 });
  });

  it('returns null for an empty page', () => {
    expect(computeDropTarget({ version: 1, sections: [] }, [], { x: 0, y: 0 }, 'block')).toBeNull();
  });
});

describe('toMoveTarget', () => {
  it('lowers a later index when a block moves within its own column', () => {
    const { document, section, first } = layout();

    expect(toMoveTarget(document, first.id, { columnId: section.columns[0].id, index: 2 })).toEqual({
      columnId: section.columns[0].id,
      index: 1
    });
  });

  it('keeps an earlier index and targets in other columns unchanged', () => {
    const { document, section, second, empty } = layout();

    expect(toMoveTarget(document, second.id, { columnId: section.columns[0].id, index: 0 })).toEqual({
      columnId: section.columns[0].id,
      index: 0
    });
    expect(toMoveTarget(document, second.id, { columnId: empty.columns[0].id, index: 1 })).toEqual({
      columnId: empty.columns[0].id,
      index: 1
    });
  });

  it('lowers a later section index when a section moves down', () => {
    const { document, section } = layout();

    expect(toMoveTarget(document, section.id, { sectionIndex: 2 })).toEqual({ sectionIndex: 1 });
    expect(toMoveTarget(document, section.id, { sectionIndex: 0 })).toEqual({ sectionIndex: 0 });
  });
});
