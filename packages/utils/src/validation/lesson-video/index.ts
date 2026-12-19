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

/** The three looks the video service renders. The service owns what each one looks like. */
export const LESSON_VIDEO_THEMES = ['chalkboard', 'tablet', 'sketch'] as const;

export const LESSON_VIDEO_DEFAULT_THEME = 'chalkboard';

export const LESSON_VIDEO_STATUSES = ['draft', 'published'] as const;

export const ZLessonVideoLanguage = z.enum(LESSON_VIDEO_LANGUAGES);
export const ZLessonVideoTheme = z.enum(LESSON_VIDEO_THEMES);

export const ZLessonVideoExplainBody = z.object({
  language: ZLessonVideoLanguage.default(LESSON_VIDEO_DEFAULT_LANGUAGE),
  theme: ZLessonVideoTheme.default(LESSON_VIDEO_DEFAULT_THEME),
  /** Ignores a stored video for the same lesson text and generates again. It spends credits again. */
  force: z.boolean().optional()
});

export const ZLessonVideoQuery = z.object({
  language: ZLessonVideoLanguage.default(LESSON_VIDEO_DEFAULT_LANGUAGE)
});

export const ZLessonVideoServiceVideoParam = z.object({
  videoId: z.string().min(1).max(128)
});

export type TLessonVideoExplainBody = z.infer<typeof ZLessonVideoExplainBody>;
export type TLessonVideoLanguage = z.infer<typeof ZLessonVideoLanguage>;
export type TLessonVideoTheme = z.infer<typeof ZLessonVideoTheme>;
export type TLessonVideoStatus = (typeof LESSON_VIDEO_STATUSES)[number];
export type TLessonVideoQuery = z.infer<typeof ZLessonVideoQuery>;
