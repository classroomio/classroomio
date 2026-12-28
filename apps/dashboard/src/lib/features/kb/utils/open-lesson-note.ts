import { sidePanel } from '$features/side-panel';

export const LESSON_NOTE_PANEL_ID = 'lesson-note';
export const LESSON_NOTE_QUERY_PARAM = 'note';
const LESSON_NOTE_QUERY_VALUE = 'open';

export function openLessonNotePanel(props: { courseId: string; lessonId: string }) {
  sidePanel.toggle(LESSON_NOTE_PANEL_ID, props);
}

export function isLessonNotePanelOpen() {
  return sidePanel.activePanelId === LESSON_NOTE_PANEL_ID;
}

export function closeLessonNotePanel() {
  if (!isLessonNotePanelOpen()) return;

  sidePanel.close();
}

/** The lesson address that opens the learner's note beside the lesson. */
export function lessonNoteHref(courseId: string, lessonId: string) {
  return `/courses/${courseId}/lessons/${lessonId}?${LESSON_NOTE_QUERY_PARAM}=${LESSON_NOTE_QUERY_VALUE}`;
}

export function isLessonNoteRequested(searchParams: URLSearchParams) {
  return searchParams.get(LESSON_NOTE_QUERY_PARAM) === LESSON_NOTE_QUERY_VALUE;
}
