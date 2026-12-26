import * as z from 'zod';

import { defineBlock } from '../definition';
import { LESSON_VIDEO_LANGUAGES } from '../../lesson-video';

/**
 * A place in the lesson for the lesson's explainer video. The video itself is a pointer row the
 * video service owns: the block stores only which language it shows, and every read supplies a
 * short-lived playback token for the published video.
 */
export const ZLessonVideoBlockData = z.object({
  language: z.enum(LESSON_VIDEO_LANGUAGES).default('en')
});
export type TLessonVideoBlockData = z.infer<typeof ZLessonVideoBlockData>;

export const lessonVideoBlock = defineBlock({
  key: 'lesson_video',
  dataSchema: ZLessonVideoBlockData,
  localizedContent: false,
  media: null,
  toPublicData: null,
  agentEditableFields: []
});
