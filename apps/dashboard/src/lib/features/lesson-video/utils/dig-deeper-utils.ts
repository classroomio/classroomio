import { ErrorCodes } from '@cio/utils/errors';

import { hasErrorCode, type NormalizedApiError } from '$lib/utils/services/api/errors';

import type { CourseDigDeeperData, DigDeeperFailure, DigDeeperQuestion, SceneSuggestions } from './dig-deeper-types';

const MAX_SUGGESTIONS = 3;
const LEAST_SCENE_SUGGESTIONS = 2;

export function formatVideoTime(timeMs: number): string {
  const seconds = Math.floor(timeMs / 1000);

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The questions to offer at a scene, filled up from the rest of the lesson when the scene has too few left. None is offered twice. */
export function pickSuggestions(
  scenes: SceneSuggestions[],
  sceneIndex: number,
  asked: Pick<DigDeeperQuestion, 'question'>[]
): { questions: string[]; isFromScene: boolean } {
  const known = new Set(asked.map(({ question }) => question.toLowerCase()));
  const fresh = (scene: SceneSuggestions) =>
    scene.questions.filter((question) => {
      const key = question.toLowerCase();
      if (known.has(key)) return false;

      known.add(key);

      return true;
    });
  const here = scenes.filter((scene) => scene.index === sceneIndex).flatMap(fresh);

  if (here.length >= LEAST_SCENE_SUGGESTIONS) return { questions: here.slice(0, MAX_SUGGESTIONS), isFromScene: true };

  const elsewhere = scenes.filter((scene) => scene.index !== sceneIndex).flatMap(fresh);

  return { questions: [...here, ...elsewhere].slice(0, MAX_SUGGESTIONS), isFromScene: false };
}

/** Whether an answer can be explained on the board: "used_up" or "account_used_up" when only a monthly limit stands in the way. */
export function getVideoOffer(
  question: Pick<DigDeeperQuestion, 'hasVideo' | 'canExplain'>,
  { canAsk, videosLeft, hasAccountVideos }: { canAsk: boolean; videosLeft: number; hasAccountVideos: boolean }
): 'offered' | 'used_up' | 'account_used_up' | 'none' {
  if (question.hasVideo) return 'offered';
  if (!canAsk || !question.canExplain) return 'none';

  if (videosLeft < 1) return 'used_up';

  return hasAccountVideos ? 'offered' : 'account_used_up';
}

/** What keeps students from new answers or follow-ups this month, for the course team. */
export function getMonthNotice({
  enabled,
  month: { isIncluded, used, limits }
}: Pick<CourseDigDeeperData, 'enabled' | 'month'>): 'not_included' | 'answers_used_up' | 'videos_used_up' | null {
  if (!isIncluded) return 'not_included';
  if (!enabled) return null;
  if (used.answers >= limits.answers || used.unanswered >= limits.unanswered) return 'answers_used_up';
  if (used.videos >= limits.videos) return 'videos_used_up';

  return null;
}

export function toFailure(error: NormalizedApiError, fallback: 'answer' | 'video'): DigDeeperFailure {
  if (hasErrorCode(error, ErrorCodes.LESSON_VIDEO_QUESTION_LIMIT)) return 'limit';
  if (hasErrorCode(error, ErrorCodes.LESSON_VIDEO_UNANSWERED_LIMIT)) return 'unanswered_limit';
  if (hasErrorCode(error, ErrorCodes.LESSON_VIDEO_QUESTION_ORGANIZATION_LIMIT)) {
    return fallback === 'video' ? 'organization_video_limit' : 'organization_limit';
  }

  if (hasErrorCode(error, ErrorCodes.LESSON_VIDEO_QUESTIONS_OFF)) return 'off';

  return fallback;
}
