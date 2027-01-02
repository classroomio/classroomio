import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: false }));
vi.mock('$lib/utils/functions/translations', async () => {
  const { readable } = await import('svelte/store');

  return { t: readable((key: string) => key) };
});

const { default: LessonNoteToggle } = await import('./lesson-note-toggle.svelte');
const { sidePanel } = await import('$features/side-panel');
const { LESSON_NOTE_PANEL_ID, closeLessonNotePanel, isLessonNoteRequested, lessonNoteHref, openLessonNotePanel } =
  await import('../utils/open-lesson-note');

const props = { courseId: 'course-1', lessonId: 'lesson-1' };

sidePanel.register({
  id: LESSON_NOTE_PANEL_ID,
  titleKey: 'side_panel.titles.lesson_note',
  scope: 'lesson',
  component: (() => {}) as unknown as Component<Record<string, unknown>>,
  defaultWidth: 380,
  minWidth: 320,
  maxWidth: 520,
  widthStorageKey: 'lesson-note-panel-width'
});

afterEach(() => sidePanel.close());

describe('LessonNoteToggle', () => {
  it('renders the Take Note entry point in the lesson header', () => {
    const { body } = render(LessonNoteToggle, { props });

    expect(body).toContain('data-testid="lesson-note-toggle"');
    expect(body).toContain('aria-pressed="false"');
    expect(body).toContain('kb.take_note.open');
  });

  it('shows Close Note while the lesson note panel is open', () => {
    openLessonNotePanel(props);

    const { body } = render(LessonNoteToggle, { props });

    expect(sidePanel.activePanelId).toBe(LESSON_NOTE_PANEL_ID);
    expect(sidePanel.panelProps).toEqual(props);
    expect(body).toContain('aria-pressed="true"');
    expect(body).toContain('kb.take_note.close');
  });

  it('renders an icon-only labelled button for the mobile bottom nav', () => {
    const { body } = render(LessonNoteToggle, { props: { ...props, variant: 'icon' as const } });

    expect(body).toContain('data-testid="lesson-note-toggle-mobile"');
    expect(body).toContain('aria-label="kb.take_note.open"');
  });
});

describe('open-lesson-note', () => {
  it('toggles the panel closed on a second open', () => {
    openLessonNotePanel(props);
    openLessonNotePanel(props);

    expect(sidePanel.activePanelId).toBeNull();
  });

  it('closes only the lesson note panel', () => {
    openLessonNotePanel(props);
    closeLessonNotePanel();

    expect(sidePanel.activePanelId).toBeNull();
  });

  it('links a note back to its lesson with the panel requested', () => {
    const href = lessonNoteHref('course-1', 'lesson-1');
    const url = new URL(href, 'http://localhost');

    expect(url.pathname).toBe('/courses/course-1/lessons/lesson-1');
    expect(isLessonNoteRequested(url.searchParams)).toBe(true);
    expect(isLessonNoteRequested(new URLSearchParams())).toBe(false);
  });
});
