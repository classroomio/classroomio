import { isHistoryTransaction } from '@tiptap/pm/history';
import { Plugin, type Transaction } from '@tiptap/pm/state';
import TiptapAutoJoiner from 'tiptap-extension-auto-joiner';

function comesFromUndoOrRedo(transaction: Transaction): boolean {
  const rootTransaction: Transaction = transaction.getMeta('appendedTransaction') ?? transaction;

  return isHistoryTransaction(rootTransaction);
}

/** Joins adjacent lists of the same type after an edit, and leaves the document untouched after undo and redo. */
export const AutoJoiner = TiptapAutoJoiner.extend({
  addProseMirrorPlugins() {
    const joinerPlugins: Plugin[] = this.parent?.() ?? [];

    return joinerPlugins.map(
      ({ spec }) =>
        new Plugin({
          ...spec,
          appendTransaction(transactions, oldState, newState) {
            if (transactions.some(comesFromUndoOrRedo)) return null;

            return spec.appendTransaction?.call(this, transactions, oldState, newState);
          }
        })
    );
  }
});

export default AutoJoiner;
