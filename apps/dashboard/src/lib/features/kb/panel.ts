import type { Component } from 'svelte';

import type { SidePanelDefinition } from '$features/side-panel';
import { sidePanel } from '$features/side-panel';
import LessonNoteSidePanel from './components/lesson-note-side-panel.svelte';
import KbPageCommentsSidePanel from './components/kb-page-comments-side-panel.svelte';
import { LESSON_NOTE_PANEL_ID } from './utils/open-lesson-note';

export const KB_PAGE_COMMENTS_PANEL_ID = 'kb-page-comments';

export const lessonNotePanelDefinition: SidePanelDefinition = {
  id: LESSON_NOTE_PANEL_ID,
  titleKey: 'side_panel.titles.lesson_note',
  scope: 'lesson',
  component: LessonNoteSidePanel as unknown as Component<Record<string, unknown>>,
  defaultWidth: 380,
  minWidth: 320,
  maxWidth: 520,
  widthStorageKey: 'lesson-note-panel-width'
};

export const kbPageCommentsPanelDefinition: SidePanelDefinition = {
  id: KB_PAGE_COMMENTS_PANEL_ID,
  titleKey: 'side_panel.titles.page_comments',
  scope: 'kb',
  component: KbPageCommentsSidePanel as Component<Record<string, unknown>>,
  defaultWidth: 380,
  minWidth: 320,
  maxWidth: 520,
  widthStorageKey: 'kb-page-comments-panel-width'
};

export function openKbPageCommentsPanel() {
  sidePanel.open(KB_PAGE_COMMENTS_PANEL_ID);
}

export function toggleKbPageCommentsPanel() {
  sidePanel.toggle(KB_PAGE_COMMENTS_PANEL_ID);
}
