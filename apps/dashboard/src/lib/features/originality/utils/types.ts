import { classroomio, type InferResponseType } from '$lib/utils/services/api';

type CourseRoutes = (typeof classroomio.course)[':courseId'];
type SubmissionOriginalityRoutes = CourseRoutes['submission'][':submissionId']['originality'];
type ExerciseOriginalityRoutes = CourseRoutes['exercise'][':exerciseId']['originality'];

export type GetOrgOriginalityRequest = (typeof classroomio.organization)['originality']['$get'];
export type UpdateOrgOriginalityRequest = (typeof classroomio.organization)['originality']['$put'];
export type GetOrgOriginalitySuccess = Extract<InferResponseType<GetOrgOriginalityRequest>, { success: true }>;
export type OrgOriginalityData = GetOrgOriginalitySuccess['data'];
export type OrgOriginalitySettings = OrgOriginalityData['settings'];
export type OriginalityEntitlement = OrgOriginalityData['entitlement'];

export type GetSubmissionOriginalityRequest = SubmissionOriginalityRoutes['$get'];
export type ReviewSubmissionOriginalityRequest = SubmissionOriginalityRoutes['$patch'];
export type RecheckSubmissionOriginalityRequest = SubmissionOriginalityRoutes['checks']['$post'];
export type GetOriginalitySourceRequest = SubmissionOriginalityRoutes['sources'][':matchId']['$get'];

export type GetSubmissionOriginalitySuccess = Extract<
  InferResponseType<GetSubmissionOriginalityRequest>,
  { success: true }
>;
export type OriginalityReport = GetSubmissionOriginalitySuccess['data'];
export type OriginalityCheck = NonNullable<OriginalityReport['check']>;
export type OriginalityDocument = OriginalityReport['documents'][number];
export type OriginalityMatch = OriginalityReport['matches'][number];
export type OriginalitySpan = OriginalityMatch['spans'][number];
export type OriginalityWritingTrace = OriginalityReport['writingTraces'][number];
export type OriginalityFlags = NonNullable<OriginalityDocument['flags']>;

export type GetOriginalitySourceSuccess = Extract<InferResponseType<GetOriginalitySourceRequest>, { success: true }>;
export type OriginalitySourceDocument = GetOriginalitySourceSuccess['data'];

export type ReviewSubmissionOriginalitySuccess = Extract<
  InferResponseType<ReviewSubmissionOriginalityRequest>,
  { success: true }
>;
export type OriginalityReviewResult = ReviewSubmissionOriginalitySuccess['data'];

export type GetExerciseOriginalityRequest = ExerciseOriginalityRoutes['$get'];
export type RecheckExerciseOriginalityRequest = ExerciseOriginalityRoutes['checks']['$post'];
export type GetExerciseWritingProcessRequest = ExerciseOriginalityRoutes['writing-process']['$get'];
export type GetExerciseOriginalityClustersRequest = ExerciseOriginalityRoutes['clusters']['$get'];
export type GetExerciseOriginalitySettingsRequest = ExerciseOriginalityRoutes['settings']['$get'];
export type UpdateExerciseOriginalitySettingsRequest = ExerciseOriginalityRoutes['settings']['$put'];

export type GetExerciseOriginalitySuccess = Extract<
  InferResponseType<GetExerciseOriginalityRequest>,
  { success: true }
>;
export type ExerciseOriginalityOverview = GetExerciseOriginalitySuccess['data'];
export type ExerciseOriginalityRow = ExerciseOriginalityOverview['submissions'][number];

export type GetExerciseOriginalityClustersSuccess = Extract<
  InferResponseType<GetExerciseOriginalityClustersRequest>,
  { success: true }
>;
export type ExerciseOriginalityClusters = GetExerciseOriginalityClustersSuccess['data'];
export type ExerciseOriginalityCluster = ExerciseOriginalityClusters['clusters'][number];

export type GetExerciseOriginalitySettingsSuccess = Extract<
  InferResponseType<GetExerciseOriginalitySettingsRequest>,
  { success: true }
>;
export type ExerciseOriginalitySettings = GetExerciseOriginalitySettingsSuccess['data'];
export type ExerciseOriginalityOverrides = ExerciseOriginalitySettings['overrides'];

export type GetStudentOriginalityRequest =
  CourseRoutes['exercise'][':exerciseId']['submission'][':submissionId']['originality']['$get'];
export type GetStudentOriginalitySuccess = Extract<InferResponseType<GetStudentOriginalityRequest>, { success: true }>;
export type StudentOriginalityReport = GetStudentOriginalitySuccess['data'];
export type StudentOriginalitySource = StudentOriginalityReport['sources'][number];

export type OriginalityReviewStatus = OriginalityCheck['reviewStatus'];
export type OriginalityStudentVisibility = OrgOriginalitySettings['studentVisibility'];
