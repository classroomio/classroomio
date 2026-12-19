import type { classroomio } from '$lib/utils/services/api';

type CourseRoutes = (typeof classroomio)['course'];
type CourseRoutesWithParam = CourseRoutes[':courseId'];
type LessonRoutes = CourseRoutesWithParam['lesson'][':lessonId'];

export type ExplainLessonVideoRequest = LessonRoutes['explain-video'];

/** The scene script line ops the server streams; the player's contract, not an API DTO. */
export interface LessonVideoLine {
  t: 'meta' | 'scene' | 'say' | 'write' | 'sketch' | 'draw' | 'highlight' | 'end';
  [key: string]: unknown;
}

export interface LessonVideoWord {
  w: string;
  cs: number;
  ce: number;
  t0: number;
  t1: number;
}

export interface LessonVideoClipEvent {
  segmentIndex: number;
  text: string;
  mimeType: string;
  audioBase64: string;
  words: LessonVideoWord[];
  durationMs: number;
}

export interface LessonVideoStartEvent {
  videoId: string | null;
  cached: boolean;
  title: string;
  language: string;
  scriptVersion: string;
  voice: boolean;
}

export interface LessonVideoDoneEvent {
  videoId: string;
  title: string;
  cached: boolean;
  narrationCharacters: number;
  costUnits: number;
}

export interface ExplainLessonVideoHandlers {
  onStart?: (event: LessonVideoStartEvent) => void;
  onLine?: (line: LessonVideoLine) => void;
  onClip?: (clip: LessonVideoClipEvent) => void;
  onDone?: (event: LessonVideoDoneEvent) => void;
  onError?: (message: string, code: string) => void;
}

export const LESSON_VIDEO_THEMES = [
  { key: 'chalk', label: 'Chalkboard' },
  { key: 'tablet', label: 'Tablet ink' },
  { key: 'notebook', label: 'Sketch notebook' }
] as const;

export type LessonVideoTheme = (typeof LESSON_VIDEO_THEMES)[number]['key'];
