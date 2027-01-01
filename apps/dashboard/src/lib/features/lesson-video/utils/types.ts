import { classroomio, type InferResponseType } from '$lib/utils/services/api';

export type GetLessonVideoRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['explain-video']['$get'];

export type LessonVideoSuccess = Extract<InferResponseType<GetLessonVideoRequest>, { success: true }>;
/** `hasOwnText` comes with a media library video: whether it was made from text of its own, and so can be made again. */
export type LessonVideo = LessonVideoSuccess['data'] & { hasOwnText?: boolean };

/** The account's new videos this month, or with a `trial` its free videos in total. A `limit` of null is no limit. */
export type LessonVideoMonth = LessonVideo['monthlyVideos'];

export type LessonVideoStatus = 'loading' | 'missing' | 'ready' | 'unconfigured' | 'unavailable';

export type LessonVideoEventName = 'op' | 'clip' | 'done' | 'error';

export type LessonVideoEvent = { event: LessonVideoEventName; data: Record<string, unknown> };

/**
 * Every audio clip, the script and the studio chrome itself load from the service origin; nothing
 * player-side lives here. The studio asks its host to publish, save and close, so the lesson video
 * stays a ClassroomIO object.
 */
export interface LessonVideoIngestFrame {
  event: LessonVideoEventName;
  data: Record<string, unknown>;
}

/**
 * The service's own element. It brings its chrome and its editor; the host only hands it what the
 * stream produces, so drawing starts on the first frame rather than when the last one arrives.
 */
export interface LessonVideoElement extends HTMLElement {
  play?: () => void;
  ingest?: (frame: LessonVideoIngestFrame) => void;
}

export const LESSON_VIDEO_STUDIO_ACTIONS = [
  'generate',
  'publish',
  'unpublish',
  'save',
  'add-to-library',
  'look',
  'close',
  'pick-image',
  'voice',
  'regenerate'
] as const;

export type LessonVideoStudioAction = (typeof LESSON_VIDEO_STUDIO_ACTIONS)[number];

/** A video whose published state changed from its block, with the token that plays it in that state. */
export interface LessonVideoShown {
  videoId: string;
  status: 'draft' | 'published';
  token: string;
}

/** A picture chosen for a video. A photo from Unsplash comes with its photographer. */
export interface LessonVideoImage {
  url: string;
  alt?: string;
  credit?: { author: string; authorUrl: string; sourceUrl: string };
}

/** A free picture the studio found, with its credit in one line. */
export interface LessonVideoFoundPicture {
  id: string;
  title: string;
  credit: string;
  thumbnailUrl: string;
}

export type LessonVideoPictureSearchFailure = '' | 'busy' | 'limit' | 'offline';

/** Answers why the picture could not be used, or an empty text once the video shows it. */
type LessonVideoPicked = Promise<string>;

/** The picture of a video to replace, and the free picture search of the studio that asks. */
export interface LessonVideoPictureRequest {
  /** `words` is what to search for first. */
  picture: { name: string; words: string; scene: number };
  searchPictures: (
    words: string
  ) => Promise<{ pictures: LessonVideoFoundPicture[]; failure: LessonVideoPictureSearchFailure }>;
  onPickFound: (id: string) => LessonVideoPicked;
}

export interface LessonVideoStudioActionDetail extends Partial<LessonVideoPictureRequest> {
  action?: LessonVideoStudioAction;
  /** Comes with `look`: the name of the look the teacher chose. */
  theme?: string;
  /** Comes with `voice`: the studio voice, or the browser's own. */
  voice?: 'cloud' | 'browser';
  /** Comes with `pick-image`, and takes the picture the teacher chose. An older studio answers nothing. */
  onPick?: (image: LessonVideoImage) => LessonVideoPicked | void;
}

/** What a lesson-video block asks of the studio, which holds every action on a lesson's video. */
export interface LessonVideoStudioControls {
  openVideo: (language: string, videoId?: string) => void;
  askToRegenerate: (language: string, videoId?: string) => void;
  changePublished: (language: string, action: 'approve' | 'unpublish', videoId?: string) => Promise<void>;
  /** Opens the studio of a media library video. */
  openLibraryVideo: (assetId: string, title: string, language: string) => void;
}

export const LESSON_VIDEO_LANGUAGE_OPTIONS: { value: string; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'da', label: 'Dansk' },
  { value: 'de', label: 'Deutsch' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'it', label: 'Italiano' },
  { value: 'ja', label: '日本語' },
  { value: 'pl', label: 'Polski' },
  { value: 'pt', label: 'Português' },
  { value: 'ru', label: 'Русский' },
  { value: 'tr', label: 'Türkçe' },
  { value: 'vi', label: 'Tiếng Việt' }
];

export const LESSON_VIDEO_ELEMENT_TAG = 'cio-lesson-video';

export const LESSON_VIDEO_STUDIO_ELEMENT_TAG = 'cio-lesson-video-studio';
