import { z } from 'zod';

/** The 13 dashboard locales. A lesson video is generated for one of them at a time. */
export const LESSON_VIDEO_LANGUAGES = [
  'da',
  'de',
  'en',
  'es',
  'fr',
  'hi',
  'it',
  'ja',
  'pl',
  'pt',
  'ru',
  'tr',
  'vi'
] as const;

export const LESSON_VIDEO_DEFAULT_LANGUAGE = 'en';

/** The one name lesson videos have in an organization's AI usage. */
export const LESSON_VIDEO_USAGE_NAME = 'Video Maker';

export const LESSON_VIDEO_STATUSES = ['draft', 'published'] as const;

/** The service voice narrates and bills per character; the browser voice is free and offline. */
export const LESSON_VIDEO_VOICES = ['cloud', 'browser'] as const;

export const ZLessonVideoLanguage = z.enum(LESSON_VIDEO_LANGUAGES);
/** The name of a look. The video service owns which looks exist, so any well-formed name is stored as it is. */
export const ZLessonVideoTheme = z
  .string()
  .max(16)
  .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)?$/);

export const ZLessonVideoVoice = z.enum(LESSON_VIDEO_VOICES);

export const ZLessonVideoExplainBody = z.object({
  language: ZLessonVideoLanguage.default(LESSON_VIDEO_DEFAULT_LANGUAGE),
  /** Omit to reuse the theme saved on the lesson's video pointer. Without one the service picks the look. */
  theme: ZLessonVideoTheme.optional(),
  /** Omit to reuse the voice saved on the pointer: cloud narration, or the free browser voice. */
  voice: z.boolean().optional(),
  /** Ignores a stored video for the same lesson text and generates again. It spends credits again. */
  force: z.boolean().optional(),
  /**
   * Names one regeneration attempt, so the service starts a new generation instead of replaying
   * the one stored for this text. The same key on a retried request must reach the same attempt.
   */
  regenerationKey: z.string().trim().min(8).max(64).optional()
});

/** The configuration ClassroomIO owns, saved on the pointer row rather than in the video product. */
export const ZLessonVideoSettingsBody = z.object({
  theme: ZLessonVideoTheme.optional(),
  voice: z.boolean().optional()
});

export const ZLessonVideoQuery = z.object({
  language: ZLessonVideoLanguage.default(LESSON_VIDEO_DEFAULT_LANGUAGE)
});

/** `assetId` names a media library video in the lesson. Without it the lesson's own video is meant. */
export const ZLessonVideoInLessonQuery = ZLessonVideoQuery.extend({ assetId: z.uuid().optional() });

/** The longest text a video is made from. A longer lesson is trimmed. */
export const LESSON_VIDEO_MAX_TEXT_LENGTH = 12_000;
export const LIBRARY_VIDEO_TITLE_MAX_LENGTH = 200;

/** Pasted text without the zero bytes some documents carry, which the database refuses. */
const ZPastedText = z.string().transform((value) => value.replace(/\0/g, ''));

/** A media library video made from a teacher's own text. */
export const ZLibraryVideoCreateBody = z.object({
  title: ZPastedText.pipe(z.string().trim().min(1).max(LIBRARY_VIDEO_TITLE_MAX_LENGTH)),
  text: ZPastedText.pipe(z.string().trim().min(1).max(LESSON_VIDEO_MAX_TEXT_LENGTH))
});

export const ZLibraryVideoParam = z.object({ assetId: z.uuid() });

/** `videoId` names the video on screen, so a newer one made meanwhile is not read or changed in its place. */
export const ZLessonVideoOfLessonQuery = ZLessonVideoQuery.extend({
  videoId: z.string().trim().min(1).max(128).optional()
});

export const ZLessonVideoServiceVideoParam = z.object({
  videoId: z.string().min(1).max(128)
});

export const LESSON_VIDEO_QUESTION_MIN_LENGTH = 3;
export const LESSON_VIDEO_QUESTION_MAX_LENGTH = 200;
export const LESSON_VIDEO_FOLLOW_UP_TITLE_MAX_LENGTH = 200;

/** A question and where in the lesson video the student stopped. */
export const ZLessonVideoQuestionBody = z.object({
  assetId: z.uuid().optional(),
  language: ZLessonVideoLanguage.default(LESSON_VIDEO_DEFAULT_LANGUAGE),
  question: z
    .string()
    .trim()
    .min(LESSON_VIDEO_QUESTION_MIN_LENGTH)
    .max(LESSON_VIDEO_QUESTION_MAX_LENGTH)
    .regex(/[\p{L}\p{N}]/u),
  sceneIndex: z.number().int().min(0).max(50),
  segmentIndex: z.number().int().min(0).max(500),
  positionMs: z.number().int().min(0).max(7_200_000)
});

export const ZLessonVideoQuestionParam = z.object({ questionId: z.uuid() });
export const ZLessonVideoFollowUpParam = z.object({ followUpId: z.uuid() });

export const ZLessonVideoQuestionSettingBody = z.object({ enabled: z.boolean() });

export const ZLessonVideoFollowUpAddBody = z.object({
  title: z.string().trim().min(LESSON_VIDEO_QUESTION_MIN_LENGTH).max(LESSON_VIDEO_FOLLOW_UP_TITLE_MAX_LENGTH)
});

export type TLessonVideoQuestionBody = z.infer<typeof ZLessonVideoQuestionBody>;
export type TLessonVideoExplainBody = z.infer<typeof ZLessonVideoExplainBody>;
export type TLessonVideoLanguage = z.infer<typeof ZLessonVideoLanguage>;
export type TLessonVideoTheme = z.infer<typeof ZLessonVideoTheme>;
export type TLessonVideoStatus = (typeof LESSON_VIDEO_STATUSES)[number];
export type TLessonVideoQuery = z.infer<typeof ZLessonVideoQuery>;
export type TLessonVideoOfLessonQuery = z.infer<typeof ZLessonVideoOfLessonQuery>;
export type TLessonVideoSettingsBody = z.infer<typeof ZLessonVideoSettingsBody>;
export type TLibraryVideoCreateBody = z.infer<typeof ZLibraryVideoCreateBody>;
export type TLessonVideoVoice = z.infer<typeof ZLessonVideoVoice>;
