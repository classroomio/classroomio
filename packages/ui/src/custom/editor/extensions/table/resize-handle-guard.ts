import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { columnResizingPluginKey, pointsAtCell, TableMap } from '@tiptap/pm/tables';

function isMappedCell(doc: Node, position: number): boolean {
  if (position > doc.content.size) return false;

  const $cell = doc.resolve(position);
  if (!pointsAtCell($cell)) return false;

  const tableMap = TableMap.get($cell.node(-1));

  return tableMap.map.includes(position - $cell.start(-1));
}

/** Clears the column resize handle when it points at a position that is not a cell in the table's map. */
export function resizeHandleGuard() {
  return new Plugin({
    key: new PluginKey('tableResizeHandleGuard'),
    appendTransaction: (_transactions, _oldState, newState) => {
      const activeHandle = columnResizingPluginKey.getState(newState)?.activeHandle ?? -1;
      if (activeHandle < 0 || isMappedCell(newState.doc, activeHandle)) return null;

      return newState.tr.setMeta(columnResizingPluginKey, { setHandle: -1 });
    }
  });
}
