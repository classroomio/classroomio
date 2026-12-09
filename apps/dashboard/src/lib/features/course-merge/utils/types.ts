import { classroomio, type InferResponseType } from '$lib/utils/services/api';

export type GetCourseMergeSuggestionsRequest = typeof classroomio.course.merge.suggestions.$get;
export type PlanCourseMergeRequest = typeof classroomio.course.merge.plan.$post;
export type StartCourseMergeRequest = typeof classroomio.course.merge.$post;
export type GetCourseMergeRequest = (typeof classroomio.course.merge)[':mergeId']['$get'];
export type GetCourseMergeRevertPreviewRequest =
  (typeof classroomio.course.merge)[':mergeId']['revert-preview']['$get'];
export type RevertCourseMergeRequest = (typeof classroomio.course.merge)[':mergeId']['revert']['$post'];
export type GetCourseMergeHistoryRequest = (typeof classroomio.course.merge.course)[':courseId']['$get'];

type Success<TRequest extends (...args: never[]) => unknown> = Extract<InferResponseType<TRequest>, { success: true }>;

export type CourseMergeSuggestion = Success<GetCourseMergeSuggestionsRequest>['data'][number];
export type CourseMergePlan = Success<PlanCourseMergeRequest>['data'];
export type CourseMergePlanItem = CourseMergePlan['items'][number];
export type CourseMergePlanCell = CourseMergePlanItem['cells'][string];
export type CourseMergeOnlyInCopyItem = CourseMergePlan['onlyInCopy'][number];
export type CourseMergePlanCourse = CourseMergePlan['courses'][number];
export type CourseMergeConflict = CourseMergePlan['conflicts'][number];
export type CourseMergeStatus = Success<GetCourseMergeRequest>['data'];
export type CourseMergeRevertPreview = Success<GetCourseMergeRevertPreviewRequest>['data'];
export type CourseMergeHistoryEntry = Success<GetCourseMergeHistoryRequest>['data'][number];

export type CourseMergeStartInput = Parameters<StartCourseMergeRequest>[0]['json'];
export type CourseMergeSelection = CourseMergeStartInput['selection'];
export type CourseMergeItemRef = { copyCourseId: string; itemType: 'lesson' | 'exercise'; itemId: string };
export type CourseMergeActions = {
  addToPrimary: CourseMergeItemRef[];
  lockForCohort: CourseMergeItemRef[];
  rejectMatches: CourseMergeItemRef[];
};

/** How a copy with no cohort link joins the merged course, chosen on the Cohorts step. */
export type CourseMergeCopyChoice = {
  /** An existing cohort id, or null to create a cohort named `newCohortName`. */
  cohortId: string | null;
  newCohortName: string;
  syncRoster: boolean;
};
