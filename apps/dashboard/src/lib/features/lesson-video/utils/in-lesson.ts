/**
 * Whether the studio's video is one the lesson currently holds.
 *
 * A lesson-video block names a language, not a video: it shows whichever video the lesson holds for
 * that language, which is the one the studio opens. So the block list answers the question, as long
 * as a video exists to be shown — a block whose video was deleted still sits in the lesson, and the
 * studio must not tell a teacher that video is in a lesson that no longer has it.
 */
export function lessonVideoInLesson(input: {
  blockLanguages?: string[];
  language: string;
  videoExists: boolean;
  readInLesson: boolean;
}): boolean {
  if (!input.blockLanguages) return input.readInLesson;

  return input.videoExists && input.blockLanguages.includes(input.language);
}
