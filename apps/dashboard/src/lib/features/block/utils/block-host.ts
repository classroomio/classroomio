import { getContext, setContext } from 'svelte';
import type { BlockEditHost, BlockViewHost, NoteEditorExtras } from './types';

const VIEW_HOST_KEY = Symbol('block-view-host');
const EDIT_HOST_KEY = Symbol('block-edit-host');
const NOTE_EDITOR_EXTRAS_KEY = Symbol('note-editor-extras');

/**
 * Makes the surface's view host available to block views below. Pass a getter so a host prop stays reactive.
 */
export function setBlockViewHost(getHost: () => BlockViewHost): void {
  setContext(VIEW_HOST_KEY, getHost);
}

export function getBlockViewHost(): BlockViewHost {
  return getContext<() => BlockViewHost>(VIEW_HOST_KEY)();
}

/**
 * The view host when the component renders inside a reader; null inside the editor, which sets none.
 */
export function findBlockViewHost(): BlockViewHost | null {
  return getContext<(() => BlockViewHost) | undefined>(VIEW_HOST_KEY)?.() ?? null;
}

/**
 * Makes the surface's edit host available to block editors and pickers below.
 */
export function setBlockEditHost(getHost: () => BlockEditHost): void {
  setContext(EDIT_HOST_KEY, getHost);
}

export function getBlockEditHost(): BlockEditHost {
  return getContext<() => BlockEditHost>(EDIT_HOST_KEY)();
}

/**
 * Adds extensions and lifecycle hooks to every Note editor below. Set it above the block editor.
 */
export function setNoteEditorExtras(extras: NoteEditorExtras): void {
  setContext(NOTE_EDITOR_EXTRAS_KEY, extras);
}

/**
 * The surface's Note editor extras; null on surfaces that add none.
 */
export function findNoteEditorExtras(): NoteEditorExtras | null {
  return getContext<NoteEditorExtras | undefined>(NOTE_EDITOR_EXTRAS_KEY) ?? null;
}
