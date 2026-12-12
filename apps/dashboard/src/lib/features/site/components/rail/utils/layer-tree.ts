import type { TSiteBlock, TSiteBreakpoint, TSiteSection } from '@cio/utils/validation/site';
import type { InsertTarget } from '../../../utils/types';

export type LayerZone = { kind: 'sections' } | { kind: 'column'; columnId: string };

/**
 * Where a dragged layer row landed. `itemIds` is the zone's order after the drop, so the move target is the dragged
 * id's final position in that zone. Returns null for the zone the row left, which no longer contains it.
 */
export function resolveLayerMoveTarget(
  zone: LayerZone,
  itemIds: readonly string[],
  movedId: string
): InsertTarget | null {
  const index = itemIds.indexOf(movedId);

  if (index === -1) return null;

  if (zone.kind === 'sections') return { sectionIndex: index };

  return { columnId: zone.columnId, index };
}

/**
 * Returns the sections with one column's blocks replaced, used to preview a drag before it is committed.
 */
export function replaceColumnBlocks(sections: TSiteSection[], columnId: string, blocks: TSiteBlock[]): TSiteSection[] {
  return sections.map((section) =>
    section.columns.some((column) => column.id === columnId)
      ? {
          ...section,
          columns: section.columns.map((column) => (column.id === columnId ? { ...column, blocks } : column))
        }
      : section
  );
}

export function isHiddenOnBreakpoint(
  node: { hidden?: Partial<Record<TSiteBreakpoint, boolean>> },
  breakpoint: TSiteBreakpoint
): boolean {
  return node.hidden?.[breakpoint] === true;
}
