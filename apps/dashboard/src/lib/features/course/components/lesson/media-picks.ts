import { lessonApi } from '$features/course/api';
import type { Lesson } from '$features/course/utils/types';
import type { TLessonVideoBlockData } from '@cio/utils/validation/block';

type LessonVideo = NonNullable<Lesson['videos']>[number];
type LessonDocument = NonNullable<Lesson['documents']>[number];
type PickHandler<T> = (items: T[]) => void;

let videoHandler: PickHandler<LessonVideo> | null = null;
let videoMakerHandler: ((video: TLessonVideoBlockData) => void) | null = null;
let documentHandler: PickHandler<LessonDocument> | null = null;

/**
 * Routes videos the add-video modal produces to `handler` instead of the lesson's video list.
 * `onVideoMaker` takes a Video Maker video of the media library; without it those cannot be picked.
 * @returns a function that stops capturing.
 */
export function captureLessonVideoPicks(
  handler: PickHandler<LessonVideo>,
  onVideoMaker?: (video: TLessonVideoBlockData) => void
): () => void {
  videoHandler = handler;
  videoMakerHandler = onVideoMaker ?? null;

  return () => {
    if (videoHandler !== handler) return;

    videoHandler = null;
    videoMakerHandler = null;
  };
}

/** Whether the surface that opened the add-video modal can show a Video Maker video. */
export function canPickVideoMakerVideos(): boolean {
  return videoMakerHandler !== null;
}

export function pickVideoMakerVideo(video: TLessonVideoBlockData): void {
  videoMakerHandler?.(video);
}

/** Whether a picker is capturing the add-video modal's videos, so the modal can produce them without a lesson. */
export function isCapturingVideoPicks(): boolean {
  return videoHandler !== null;
}

/**
 * Routes documents the add-document modal produces to `handler` instead of the lesson's document list.
 * @returns a function that stops capturing.
 */
export function captureLessonDocumentPicks(handler: PickHandler<LessonDocument>): () => void {
  documentHandler = handler;

  return () => {
    if (documentHandler === handler) documentHandler = null;
  };
}

export function addLessonVideos(videos: LessonVideo[]): void {
  if (videos.length === 0) return;

  if (videoHandler) {
    videoHandler(videos);
    return;
  }

  lessonApi.updateLessonState('videos', videos, { append: true });
}

export function addLessonDocuments(documents: LessonDocument[]): void {
  if (documents.length === 0) return;

  if (documentHandler) {
    documentHandler(documents);
    return;
  }

  lessonApi.updateLessonState('documents', documents, { append: true });
}
