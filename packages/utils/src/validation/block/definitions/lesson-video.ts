import * as z from 'zod';

import { defineBlock } from '../definition';
import { LESSON_VIDEO_LANGUAGES } from '../../lesson-video';

/**
 * A place in the lesson for a Video Maker video: the media library video `assetId` names, or the lesson's own
 * video when there is none. The block stores no more than that and the language, and every read supplies a
 * short-lived playback token for the published video.
 */
export const ZLessonVideoBlockData = z.object({
  language: z.enum(LESSON_VIDEO_LANGUAGES).default('en'),
  assetId: z.uuid().optional()
});
export type TLessonVideoBlockData = z.infer<typeof ZLessonVideoBlockData>;

export const lessonVideoBlock = defineBlock({
  key: 'lesson_video',
  dataSchema: ZLessonVideoBlockData,
  localizedContent: false,
  media: 'video_maker',
  toPublicData: null,
  agentEditableFields: []
});
