import { classroomio, type InferResponseType } from '$lib/utils/services/api';

export type GetLessonVideoRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['explain-video']['$get'];

export type LessonVideoSuccess = Extract<InferResponseType<GetLessonVideoRequest>, { success: true }>;
export type LessonVideo = LessonVideoSuccess['data'];

export type LessonVideoStatus = 'loading' | 'missing' | 'ready' | 'unconfigured' | 'unavailable';

export type LessonVideoEventName = 'op' | 'clip' | 'done' | 'error';

export type LessonVideoEvent = { event: LessonVideoEventName; data: Record<string, unknown> };

export type LessonVideoTheme = 'chalkboard' | 'tablet' | 'sketch';

export const LESSON_VIDEO_THEME_OPTIONS: { value: LessonVideoTheme; labelKey: string }[] = [
  { value: 'chalkboard', labelKey: 'lesson_video.theme.chalkboard' },
  { value: 'tablet', labelKey: 'lesson_video.theme.tablet' },
  { value: 'sketch', labelKey: 'lesson_video.theme.sketch' }
];

export const DEFAULT_LESSON_VIDEO_THEME: LessonVideoTheme = 'chalkboard';

/** Every audio clip and the script itself load from the service origin; nothing player-side lives here. */
export interface LessonVideoElement extends HTMLElement {
  ingest?: (event: LessonVideoEvent) => void;
  play?: () => void;
  pause?: () => void;
}

export const LESSON_VIDEO_ELEMENT_TAG = 'cio-lesson-video';
