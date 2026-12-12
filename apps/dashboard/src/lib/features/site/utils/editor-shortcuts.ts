import type { SiteEditorStore } from '../editor/editor-store.svelte';

type SiteShortcutEvent = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'target'>;

const TEXT_ENTRY_SELECTOR = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

/**
 * Applies the editor keyboard shortcuts to a store and reports whether the event was handled. Events that start inside
 * a text field are left alone so typing keeps working.
 */
export function handleEditorShortcut(event: SiteShortcutEvent, store: SiteEditorStore): boolean {
  if ((event.target as Element | null)?.closest?.(TEXT_ENTRY_SELECTOR)) return false;

  const hasModifier = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();

  if (hasModifier && key === 'z') {
    if (event.shiftKey) store.redo();
    else store.undo();

    return true;
  }

  if (hasModifier && key === 'y') {
    store.redo();

    return true;
  }

  if (hasModifier && key === 'd') {
    store.duplicateSelected();

    return true;
  }

  if (hasModifier && key === 's') {
    void store.flush();

    return true;
  }

  if (hasModifier) return false;

  if (key === 'escape') {
    store.selectParent();

    return true;
  }

  if ((key === 'delete' || key === 'backspace') && store.selectedId) {
    store.deleteSelected();

    return true;
  }

  return false;
}
