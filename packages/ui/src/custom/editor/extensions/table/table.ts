import { Table as TiptapTable } from '@tiptap/extension-table';
import { resizeHandleGuard } from './resize-handle-guard';

export const Table = TiptapTable.extend({
  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), resizeHandleGuard()];
  }
}).configure({
  resizable: true,
  lastColumnResizable: true,
  allowTableNodeSelection: true
});

export default Table;
