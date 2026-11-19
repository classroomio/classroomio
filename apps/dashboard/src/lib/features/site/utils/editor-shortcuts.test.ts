import { describe, expect, it, vi } from 'vitest';
import { handleEditorShortcut } from './editor-shortcuts';
import type { SiteEditorStore } from '../editor/editor-store.svelte';

type ShortcutEvent = Parameters<typeof handleEditorShortcut>[0];

function keyEvent(init: { key: string; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; target?: unknown }) {
  return { metaKey: false, ctrlKey: false, shiftKey: false, target: null, ...init } as ShortcutEvent;
}

function createStore(selectedId: string | null = 'block-1') {
  return {
    selectedId,
    undo: vi.fn(),
    redo: vi.fn(),
    duplicateSelected: vi.fn(),
    deleteSelected: vi.fn(),
    selectParent: vi.fn(),
    flush: vi.fn()
  } as unknown as SiteEditorStore & Record<string, ReturnType<typeof vi.fn>>;
}

describe('handleEditorShortcut', () => {
  it('undoes and redoes with the modifier key', () => {
    const store = createStore();

    expect(handleEditorShortcut(keyEvent({ key: 'z', metaKey: true }), store)).toBe(true);
    expect(store.undo).toHaveBeenCalledTimes(1);

    handleEditorShortcut(keyEvent({ key: 'z', ctrlKey: true, shiftKey: true }), store);
    handleEditorShortcut(keyEvent({ key: 'y', ctrlKey: true }), store);
    expect(store.redo).toHaveBeenCalledTimes(2);
  });

  it('duplicates, deletes and selects the parent', () => {
    const store = createStore();

    handleEditorShortcut(keyEvent({ key: 'd', metaKey: true }), store);
    handleEditorShortcut(keyEvent({ key: 'Delete' }), store);
    handleEditorShortcut(keyEvent({ key: 'Escape' }), store);

    expect(store.duplicateSelected).toHaveBeenCalledTimes(1);
    expect(store.deleteSelected).toHaveBeenCalledTimes(1);
    expect(store.selectParent).toHaveBeenCalledTimes(1);
  });

  it('ignores delete when nothing is selected', () => {
    const store = createStore(null);

    expect(handleEditorShortcut(keyEvent({ key: 'Backspace' }), store)).toBe(false);
    expect(store.deleteSelected).not.toHaveBeenCalled();
  });

  it('leaves events from text fields alone', () => {
    const store = createStore();
    const event = keyEvent({ key: 'Backspace', target: { closest: () => ({}) } });

    expect(handleEditorShortcut(event, store)).toBe(false);
    expect(store.deleteSelected).not.toHaveBeenCalled();
  });
});
