import type { Content, Editor, Extensions } from '@tiptap/core';
import type { EditorState, Transaction } from '@tiptap/pm/state';

import type { EditorView } from '@tiptap/pm/view';
import type { Snippet } from 'svelte';

export type { Content, Editor, Extensions, HTMLContent } from '@tiptap/core';

export type EditorToolbarPreset = 'default' | 'email';

export interface EdraEditorProps {
  placeholder?: string | ((node: any) => string);
  content?: Content;
  editable?: boolean;
  editor?: Editor;
  autofocus?: boolean;
  onUpdate?: (args: { editor: Editor; transaction: Transaction }) => void;
  class?: string;
  onImageUpload?: (file: File) => Promise<string>;
  onSearchUnsplash?: (query: string) => Promise<UnsplashPhoto[]>;
  onUnsplashSelect?: (photo: UnsplashPhoto) => void;
  emailSafe?: boolean;
  extraExtensions?: Extensions;
}

export interface EditorProps {
  // Content of the editor
  content?: Content;
  // Whether the toolbar should be visible
  showToolBar?: boolean;
  toolbarPreset?: EditorToolbarPreset;
  toolbarTrailing?: Snippet<[]>;
  // Whether the editor is editable
  editable?: boolean;
  // Whether to enable localStorage persistence
  enablePersistence?: boolean;
  // localStorage key for content persistence
  contentStorageKey?: string;
  // localStorage key for editable state persistence
  editableStorageKey?: string;
  // CSS class for the editor wrapper
  class?: string;
  // CSS class for the editor itself
  editorClass?: string;
  frameless?: boolean;
  // Callback functions
  onContentChange?: (content: Content) => void;
  onEditorReady?: (editor: Editor) => void;
  onEditorDestroy?: () => void;
  onImageUpload?: (file: File) => Promise<string>;
  showDragHandle?: boolean;
  expandable?: boolean;
  expanded?: boolean;
  expandedTitle?: string;
  expandedDescription?: string;
  extraExtensions?: Extensions;
}

export interface EdraToolbarProps {
  editor: Editor;
  preset?: EditorToolbarPreset;
  trailingContent?: Snippet<[]>;
  class?: string;
  excludedCommands?: string[];
  children?: Snippet<[]>;
}

export interface ShouldShowProps {
  editor: Editor;
  element: HTMLElement;
  view: EditorView;
  state: EditorState;
  oldState?: EditorState;
  from: number;
  to: number;
}

export interface UnsplashPhoto {
  id: string | number;
  user: { name: string; username: string };
  urls: { regular: string };
  alt_description: string;
  links?: { download_location?: string };
}
