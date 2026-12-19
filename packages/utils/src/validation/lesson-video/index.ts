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

/** Longer lessons are trimmed before the model sees them; the player runs a minute or two either way. */
export const LESSON_VIDEO_MAX_TEXT_CHARS = 12_000;

export const ZLessonVideoLanguage = z.enum(LESSON_VIDEO_LANGUAGES);

export const ZLessonVideoExplainBody = z.object({
  language: ZLessonVideoLanguage.default(LESSON_VIDEO_DEFAULT_LANGUAGE),
  /** Ignores a cached script and generates again. It spends credits even when a script exists. */
  force: z.boolean().optional()
});

export type TLessonVideoExplainBody = z.infer<typeof ZLessonVideoExplainBody>;
export type TLessonVideoLanguage = z.infer<typeof ZLessonVideoLanguage>;

export const ZLessonVideoScriptQuery = z.object({
  language: ZLessonVideoLanguage.default(LESSON_VIDEO_DEFAULT_LANGUAGE)
});

export type TLessonVideoScriptQuery = z.infer<typeof ZLessonVideoScriptQuery>;
