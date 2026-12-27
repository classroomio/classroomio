import { getLatestLessonVideoRef, updateLessonVideoRefSettings } from '@cio/db/queries/lesson-video-ref';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import type {
  TLessonVideoLanguage,
  TLessonVideoSettingsBody,
  TLessonVideoTheme
} from '@cio/utils/validation/lesson-video';

export interface LessonVideoSettings {
  /** Absent until the lesson has a video: the video service then picks the look. */
  theme?: TLessonVideoTheme;
  /** True when the service narrates, false when the player speaks. */
  voice: boolean;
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

  const storedVoice = ref?.voiceEnabled ?? true;

  return {
    theme: input.requested?.theme ?? ref?.theme,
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
  serviceVideoId?: string;
  settings: TLessonVideoSettingsBody;
}): Promise<LessonVideoSettings> {
  const updated = await updateLessonVideoRefSettings({
    organizationId: input.organizationId,
    lessonId: input.lessonId,
    language: input.language,
    serviceVideoId: input.serviceVideoId,
    theme: input.settings.theme,
    voiceEnabled: input.settings.voice
  });

  if (!updated) {
    throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
  }

  return { theme: updated.theme, voice: updated.voiceEnabled };
}
