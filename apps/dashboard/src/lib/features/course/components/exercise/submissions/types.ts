import type { SubmissionAnswer, SubmissionListItem } from '$features/course/utils/types';
import type { PresentedOrder } from '$features/course/utils/presented-order-utils';

type ApiProfile = NonNullable<NonNullable<SubmissionListItem['groupmember']>['profile']>;
type ExerciseSubmissionProfile = Required<Pick<ApiProfile, 'id' | 'fullname' | 'avatarUrl'>>;

type ExerciseSubmissionAnswer = {
  id: SubmissionAnswer['id'];
  questionId: SubmissionAnswer['questionId'];
  answerData?: SubmissionAnswer['answerData'];
  point: NonNullable<SubmissionAnswer['point']>;
  submissionId: NonNullable<SubmissionAnswer['submissionId']>;
  groupMemberId: NonNullable<SubmissionAnswer['groupMemberId']>;
};

/** Normalized submission for exercise submissions UI (profile/answer defaults filled by transform) */
export type ExerciseSubmissions = {
  id: SubmissionListItem['id'];
  statusId: NonNullable<SubmissionListItem['statusId']>;
  createdAt: string | null;
  groupmember: { profile: ExerciseSubmissionProfile } | null;
  answers: ExerciseSubmissionAnswer[];
  presentedOrder: PresentedOrder | null;
};
