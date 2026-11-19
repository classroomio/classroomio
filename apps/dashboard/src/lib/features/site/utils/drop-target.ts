import type { TSitePageDocument } from '@cio/utils/validation/site';
import { findNode } from './document-commands';
import type { InsertTarget } from './types';

export type DropNodeRect = {
  id: string;
  kind: 'section' | 'column' | 'block';
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export type DropIndicator = { top: number; left: number; width: number };

export type DropResult = { target: InsertTarget; indicator: DropIndicator };

function contains(rect: DropNodeRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

function innermostBlock(rects: DropNodeRect[], x: number, y: number): DropNodeRect | undefined {
  return rects.find((rect) => rect.kind === 'block' && contains(rect, x, y));
}

function sectionBoundary(document: TSitePageDocument, rects: DropNodeRect[], y: number): DropResult | null {
  const sectionRects = document.sections
    .map((section) => rects.find((rect) => rect.id === section.id))
    .filter((rect): rect is DropNodeRect => rect !== undefined);

  if (sectionRects.length === 0) return null;

  const firstRect = sectionRects[0];
  const lastRect = sectionRects[sectionRects.length - 1];
  const left = Math.min(...sectionRects.map((rect) => rect.left));
  const width = Math.max(...sectionRects.map((rect) => rect.right)) - left;
  let sectionIndex = sectionRects.findIndex((rect) => y < (rect.top + rect.bottom) / 2);

  if (sectionIndex === -1) sectionIndex = sectionRects.length;

  const top = sectionIndex === sectionRects.length ? lastRect.bottom : sectionRects[sectionIndex].top;

  return { target: { sectionIndex }, indicator: { top: sectionIndex === 0 ? firstRect.top : top, left, width } };
}

/**
 * Where a drop at `(x, y)` would insert. Blocks accept drops before and after any block and inside empty columns,
 * sections (or a layout from the library) only land between sections. Coordinates share one space with the rects.
 */
export function computeDropTarget(
  document: TSitePageDocument,
  rects: DropNodeRect[],
  point: { x: number; y: number },
  dragKind: 'block' | 'section'
): DropResult | null {
  if (dragKind === 'section') return sectionBoundary(document, rects, point.y);

  const blockRect = innermostBlock(rects, point.x, point.y);

  if (blockRect) {
    for (const section of document.sections) {
      for (const column of section.columns) {
        const blockIndex = column.blocks.findIndex((block) => block.id === blockRect.id);

        if (blockIndex === -1) continue;

        const isAfter = point.y >= (blockRect.top + blockRect.bottom) / 2;

        return {
          target: { columnId: column.id, index: isAfter ? blockIndex + 1 : blockIndex },
          indicator: {
            top: isAfter ? blockRect.bottom : blockRect.top,
            left: blockRect.left,
            width: blockRect.right - blockRect.left
          }
        };
      }
    }
  }

  const columnRect = rects.find((rect) => rect.kind === 'column' && contains(rect, point.x, point.y));

  if (columnRect) {
    const column = document.sections
      .flatMap((section) => section.columns)
      .find((candidate) => candidate.id === columnRect.id);

    if (column) {
      const blockRects = column.blocks
        .map((block) => rects.find((rect) => rect.id === block.id))
        .filter((rect): rect is DropNodeRect => rect !== undefined);
      const index = blockRects.filter((rect) => (rect.top + rect.bottom) / 2 < point.y).length;
      const anchor = blockRects[index - 1];
      const top = anchor ? anchor.bottom : (blockRects[0]?.top ?? columnRect.top);

      return {
        target: { columnId: column.id, index },
        indicator: { top, left: columnRect.left, width: columnRect.right - columnRect.left }
      };
    }
  }

  return sectionBoundary(document, rects, point.y);
}

/**
 * Converts a drop target computed against the current layout into the final-position form `moveNode` expects, where the
 * moved node has already been lifted out of its list.
 */
export function toMoveTarget(document: TSitePageDocument, nodeId: string, target: InsertTarget): InsertTarget {
  const location = findNode(document, nodeId);

  if (location?.kind === 'section' && 'sectionIndex' in target && target.sectionIndex > location.sectionIndex) {
    return { sectionIndex: target.sectionIndex - 1 };
  }

  if (location?.kind === 'block' && 'columnId' in target) {
    const sourceColumn = document.sections[location.sectionIndex].columns[location.columnIndex];

    if (sourceColumn.id === target.columnId && target.index > location.blockIndex) {
      return { columnId: target.columnId, index: target.index - 1 };
    }
  }

  return target;
}
