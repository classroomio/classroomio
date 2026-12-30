import { classroomio, type InferResponseType } from '$lib/utils/services/api';

import type { LessonVideoElement } from './types';

type LessonDigDeeper = (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['dig-deeper'];
type CourseDigDeeper = (typeof classroomio.course)[':courseId']['dig-deeper'];

export type GetDigDeeperRequest = LessonDigDeeper['$get'];
export type GetSuggestionsRequest = LessonDigDeeper['suggestions']['$get'];
export type AskQuestionRequest = LessonDigDeeper['questions']['$post'];
export type OpenFollowUpRequest = LessonDigDeeper['questions'][':questionId']['video']['$post'];
export type OpenAddedFollowUpRequest = LessonDigDeeper['added'][':followUpId']['$get'];

export type GetCourseDigDeeperRequest = CourseDigDeeper['$get'];
export type SwitchDigDeeperRequest = CourseDigDeeper['$put'];
export type ReviewFollowUpRequest = CourseDigDeeper['questions'][':questionId']['review']['$post'];
export type AddFollowUpRequest = CourseDigDeeper['follow-ups'][':followUpId']['$put'];
export type RemoveFollowUpRequest = CourseDigDeeper['follow-ups'][':followUpId']['$delete'];

type SuccessData<T> = Extract<InferResponseType<T>, { success: true }> extends { data: infer Data } ? Data : never;

export type DigDeeperState = SuccessData<GetDigDeeperRequest>;
export type DigDeeperQuestion = DigDeeperState['questions'][number];
export type AddedFollowUp = DigDeeperState['added'][number];
export type SceneSuggestions = SuccessData<GetSuggestionsRequest>[number];
export type CourseDigDeeperData = SuccessData<GetCourseDigDeeperRequest>;
export type CourseQuestion = CourseDigDeeperData['questions'][number];
export type FollowUpReview = SuccessData<ReviewFollowUpRequest>;

export interface FollowUpMedia {
  playerOrigin: string;
  playback: { token: string };
}

export interface OpenedFollowUp extends FollowUpMedia {
  title: string;
  isChecked: boolean;
}

/** Where the student stopped, as the player reports it. */
export interface LessonVideoMoment {
  timeMs: number;
  sceneIndex: number;
  sceneTitle: string;
  segmentIndex: number;
  sentence: string;
  ended: boolean;
}

export type DigDeeperLesson = {
  courseId: string;
  lessonId: string;
};

export type DigDeeperProps = DigDeeperLesson & {
  /** The media library video the block shows. Absent for the lesson's own video. */
  assetId?: string;
  language: string;
  theme: string;
  element: LessonVideoElement;
  /** True when students can write to the teacher in comments under the lesson. */
  hasComments: boolean;
  /** True while a follow-up takes the place of the lesson video. */
  isFollowUpOpen: boolean;
};

export type DigDeeperStep = 'ask' | 'looking' | 'answer' | 'drawing';
export type DigDeeperFailure =
  | 'answer'
  | 'video'
  | 'limit'
  | 'unanswered_limit'
  | 'organization_limit'
  | 'organization_video_limit'
  | 'off';
