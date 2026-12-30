import { readLessonVideo, type LessonVideoRead } from './client';

const CHECK_AGAIN_MS = 5_000;

/** The languages a lesson's video is being made in. An API that does not report them has none. */
export function languagesBeingMade(read: LessonVideoRead): string[] {
  if (read.state === 'missing') return read.languagesBeingMade ?? [];
  if (read.state === 'ready') return read.video.languagesBeingMade ?? [];

  return [];
}

/**
 * Waits until nobody is making the lesson's video in this language any more, and tells whether a new one came of it.
 * Returns null when the caller stopped waiting.
 */
export async function waitForLessonVideo(input: {
  /** Null for a media library video, whose entry `lessonId` then names. */
  courseId: string | null;
  lessonId: string;
  language: string;
  isStopped: () => boolean;
}): Promise<{ isMade: boolean } | null> {
  const { courseId, lessonId, language, isStopped } = input;
  let newestBefore: { videoId?: string } | null = null;

  while (true) {
    const read = await readLessonVideo(courseId, lessonId, language);
    if (isStopped()) return null;

    if (read.state === 'ready' || read.state === 'missing') {
      const videoId = read.state === 'ready' ? read.video.videoId : undefined;
      if (!languagesBeingMade(read).includes(language)) {
        return { isMade: newestBefore === null || newestBefore.videoId !== videoId };
      }

      newestBefore ??= { videoId };
    }

    await new Promise((resolve) => setTimeout(resolve, CHECK_AGAIN_MS));
    if (isStopped()) return null;
  }
}
