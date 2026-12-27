import { getLatestLessonVideoRef, updateLessonVideoRefSettings } from '@cio/db/queries/lesson-video-ref';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  LESSON_VIDEO_DEFAULT_THEME,
  type TLessonVideoLanguage,
  type TLessonVideoSettingsBody,
  type TLessonVideoTheme
} from '@cio/utils/validation/lesson-video';

export interface LessonVideoSettings {
  theme: TLessonVideoTheme;
  /** True when the service narrates, false when the player speaks. */
  voice: boolean;
}

function isTheme(value: string | undefined): value is TLessonVideoTheme {
  return value === 'chalkboard' || value === 'tablet' || value === 'sketch';
}

/**
 * The settings a generation should use: what the caller asked for, else what the lesson's video
 * pointer already holds, else the defaults. The video product owns how a theme looks; this only
 * remembers the teacher's choice.
 */
export async function resolveLessonVideoSettings(input: {
  organizationId: string;
  lessonId: string;
  language: TLessonVideoLanguage;
  requested?: { theme?: TLessonVideoTheme; voice?: boolean };
}): Promise<LessonVideoSettings> {
  const ref = await getLatestLessonVideoRef({
    organizationId: input.organizationId,
    lessonId: input.lessonId,
    language: input.language
  });

  const storedTheme = ref && isTheme(ref.theme) ? ref.theme : LESSON_VIDEO_DEFAULT_THEME;
  const storedVoice = ref?.voiceEnabled ?? true;

  return {
    theme: input.requested?.theme ?? storedTheme,
    voice: input.requested?.voice ?? storedVoice
  };
}

/**
 * Saves the configuration ClassroomIO owns. It lives on the pointer row, so a later generation of
 * the same lesson reuses it without the client resending it.
 */
export async function saveLessonVideoSettings(input: {
  organizationId: string;
  lessonId: string;
  language: TLessonVideoLanguage;
  settings: TLessonVideoSettingsBody;
}): Promise<LessonVideoSettings> {
  const updated = await updateLessonVideoRefSettings({
    organizationId: input.organizationId,
    lessonId: input.lessonId,
    language: input.language,
    theme: input.settings.theme,
    voiceEnabled: input.settings.voice
  });

  if (!updated) {
    throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
  }

  return { theme: isTheme(updated.theme) ? updated.theme : LESSON_VIDEO_DEFAULT_THEME, voice: updated.voiceEnabled };
}
