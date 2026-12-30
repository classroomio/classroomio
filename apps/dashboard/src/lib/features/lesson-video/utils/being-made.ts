import { readLessonVideo, type LessonVideoRead } from './client';

export const CHECK_AGAIN_MS = 5_000;

interface WatchedLessonVideo {
  /** Null for a media library video, whose entry `lessonId` then names. */
  courseId: string | null;
  lessonId: string;
  isStopped: () => boolean;
}

/** The languages a lesson's video is being made in. An API that does not report them has none. */
export function languagesBeingMade(read: LessonVideoRead): string[] {
  if (read.state === 'unconfigured') return [];
  if (read.state === 'ready') return read.video.languagesBeingMade ?? [];

  return read.languagesBeingMade ?? [];
}

function shownVideoId(read: LessonVideoRead): string | undefined {
  if (read.state === 'ready') return read.video.videoId;

  return read.state === 'unavailable' ? (read.videoId ?? undefined) : undefined;
}

/** Whether a read tells how things stand. One that never reached the API does not. */
function isConclusive(read: LessonVideoRead): boolean {
  if (read.state === 'unavailable') return read.languagesBeingMade !== undefined;

  return read.state !== 'unconfigured';
}

/**
 * Reads the lesson's video once more after a few seconds when the first read says nobody is making one, because a
 * request sent just before may not have been registered yet. Returns null when the caller stopped waiting.
 */
export async function checkAgainForGeneration(
  input: WatchedLessonVideo & { language?: string; firstRead: LessonVideoRead }
): Promise<LessonVideoRead | null> {
  const { courseId, lessonId, language, firstRead, isStopped } = input;
  if (firstRead.state === 'unconfigured' || languagesBeingMade(firstRead).length > 0) return firstRead;

  await new Promise((resolve) => setTimeout(resolve, CHECK_AGAIN_MS));
  if (isStopped()) return null;

  const read = await readLessonVideo(courseId, lessonId, language);

  return isStopped() ? null : read;
}

/**
 * Waits until nobody is making the lesson's video in this language any more, and tells whether a new one came of it.
 * While one is being made the API still answers with the video from before, so another one afterwards is the new one.
 * `firstRead` is the caller's own read of the lesson's newest video, if it has one.
 * Returns null when the caller stopped waiting.
 */
export async function waitForLessonVideo(
  input: WatchedLessonVideo & { language: string; firstRead?: LessonVideoRead }
): Promise<{ isMade: boolean } | null> {
  const { courseId, lessonId, language, isStopped } = input;
  let read = input.firstRead ?? (await readLessonVideo(courseId, lessonId, language));
  let newestBefore: { videoId?: string } | null = null;

  while (true) {
    if (isStopped()) return null;

    if (isConclusive(read)) {
      const videoId = shownVideoId(read);
      if (!languagesBeingMade(read).includes(language)) {
        return { isMade: newestBefore === null || newestBefore.videoId !== videoId };
      }

      newestBefore ??= { videoId };
    }

    await new Promise((resolve) => setTimeout(resolve, CHECK_AGAIN_MS));
    if (isStopped()) return null;

    read = await readLessonVideo(courseId, lessonId, language);
  }
}
