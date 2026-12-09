import { classroomio, type InferRequestType, type InferResponseType } from '$lib/utils/services/api';
import type { TCourseInvitePreset } from '@cio/utils/validation/course/invite';
import type { TLocale } from '@cio/db/types';
import type { NonAutoGradableQuestionOffender } from '@cio/utils/validation/course';
import type {
  TCoursePeopleActivityWindow,
  TCoursePeopleEnrolledWindow,
  TCoursePeopleMembership,
  TCoursePeopleProgress,
  TCoursePeopleSortBy,
  TCoursePeopleSortOrder
} from '@cio/utils/validation/course/people';

// List lessons types
export type ListLessonsRequest = (typeof classroomio.course)[':courseId']['lesson']['$get'];
export type ListLessonsResponse = InferResponseType<ListLessonsRequest> | null;
export type ListLessonsSuccess = Extract<InferResponseType<ListLessonsRequest>, { success: true }>;
export type ListLessons = ListLessonsSuccess['data'];

// Get lesson types
export type GetLessonRequest = (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['$get'];
export type GetLessonResponse = InferResponseType<GetLessonRequest> | null;
export type GetLessonVideoStatusRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['video-status']['$get'];
export type GetLessonVideoStatusSuccess = Extract<InferResponseType<GetLessonVideoStatusRequest>, { success: true }>;
export type LessonVideoHlsStatuses = GetLessonVideoStatusSuccess['data']['statuses'];
export type LessonVideoHlsStatus = LessonVideoHlsStatuses[string];

export type GetLessonSuccess = Extract<InferResponseType<GetLessonRequest>, { success: true }>;
export type Lesson = GetLessonSuccess['data'];

// Create lesson types
export type CreateLessonRequest = (typeof classroomio.course)[':courseId']['lesson']['$post'];
export type CreateLessonResponse = InferResponseType<CreateLessonRequest>;
export type CreateLessonSuccess = Extract<CreateLessonResponse, { success: true }>;
export type CreateLessonData = CreateLessonSuccess['data'];

// Update lesson types
export type UpdateLessonRequest = (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['$put'];
export type UpdateLessonResponse = InferResponseType<UpdateLessonRequest>;
export type UpdateLessonSuccess = Extract<UpdateLessonResponse, { success: true }>;
export type UpdateLessonData = UpdateLessonSuccess['data'];

// Delete lesson types
export type DeleteLessonRequest = (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['$delete'];
export type DeleteLessonResponse = InferResponseType<DeleteLessonRequest>;
export type DeleteLessonSuccess = Extract<DeleteLessonResponse, { success: true }>;
export type DeleteLessonData = DeleteLessonSuccess['data'];

// Create course section types
export type CreateCourseSectionRequest = (typeof classroomio.course)[':courseId']['section']['$post'];
export type CreateCourseSectionResponse = InferResponseType<CreateCourseSectionRequest>;
export type CreateCourseSectionSuccess = Extract<CreateCourseSectionResponse, { success: true }>;
export type CreateCourseSectionData = CreateCourseSectionSuccess['data'];

// Update course section types
export type UpdateCourseSectionRequest = (typeof classroomio.course)[':courseId']['section'][':sectionId']['$put'];
export type UpdateCourseSectionResponse = InferResponseType<UpdateCourseSectionRequest>;
export type UpdateCourseSectionSuccess = Extract<UpdateCourseSectionResponse, { success: true }>;
export type UpdateCourseSectionData = UpdateCourseSectionSuccess['data'];

// Delete course section types
export type DeleteCourseSectionRequest = (typeof classroomio.course)[':courseId']['section'][':sectionId']['$delete'];
export type DeleteCourseSectionResponse = InferResponseType<DeleteCourseSectionRequest>;
export type DeleteCourseSectionSuccess = Extract<DeleteCourseSectionResponse, { success: true }>;
export type DeleteCourseSectionData = DeleteCourseSectionSuccess['data'];

// Reorder course sections types
export type ReorderCourseSectionsRequest = (typeof classroomio.course)[':courseId']['section']['reorder']['$post'];
export type ReorderCourseSectionsResponse = InferResponseType<ReorderCourseSectionsRequest>;
export type ReorderCourseSectionsSuccess = Extract<ReorderCourseSectionsResponse, { success: true }>;
export type ReorderCourseSectionsData = ReorderCourseSectionsSuccess['data'];

// Promote ungrouped section types
export type PromoteUngroupedSectionRequest =
  (typeof classroomio.course)[':courseId']['section']['promote-ungrouped']['$post'];
export type PromoteUngroupedSectionResponse = InferResponseType<PromoteUngroupedSectionRequest>;
export type PromoteUngroupedSectionSuccess = Extract<PromoteUngroupedSectionResponse, { success: true }>;
export type PromoteUngroupedSectionData = PromoteUngroupedSectionSuccess['data'];

// Course Section type (derived from Course API response which includes course_section array)
// Since sections are returned as part of Course, we can use CreateCourseSectionData or UpdateCourseSectionData
// But for consistency, we'll use the create response as the base type
export type CourseSection = CreateCourseSectionData;

// Course Section with lessons (used when sections are populated with their lessons)
export interface CourseSectionWithLessons extends CourseSection {
  lessons: ListLessons;
}

// Get lesson comments types
export type GetLessonCommentsRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['comment']['$get'];
export type GetLessonCommentsResponse = InferResponseType<GetLessonCommentsRequest> | null;
export type GetLessonCommentsSuccess = Extract<InferResponseType<GetLessonCommentsRequest>, { success: true }>;
export type LessonCommentsData = GetLessonCommentsSuccess['data'];
export type LessonComments = LessonCommentsData['items'];

// Create lesson comment types
export type CreateLessonCommentRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['comment']['$post'];
export type CreateLessonCommentResponse = InferResponseType<CreateLessonCommentRequest>;
export type CreateLessonCommentSuccess = Extract<CreateLessonCommentResponse, { success: true }>;
export type CreateLessonComment = CreateLessonCommentSuccess['data'];

// Delete lesson comment types
export type DeleteLessonCommentRequest =
  (typeof classroomio.course)[':courseId']['lesson']['comment'][':commentId']['$delete'];
export type DeleteLessonCommentResponse = InferResponseType<DeleteLessonCommentRequest>;
export type DeleteLessonCommentSuccess = Extract<DeleteLessonCommentResponse, { success: true }>;
export type DeleteLessonCommentData = DeleteLessonCommentSuccess['data'];

// Update lesson comment types
export type UpdateLessonCommentRequest =
  (typeof classroomio.course)[':courseId']['lesson']['comment'][':commentId']['$put'];
export type UpdateLessonCommentResponse = InferResponseType<UpdateLessonCommentRequest>;
export type UpdateLessonCommentSuccess = Extract<UpdateLessonCommentResponse, { success: true }>;
export type UpdateLessonCommentData = UpdateLessonCommentSuccess['data'];

// Payment request types
export type CreatePaymentRequestRequest = (typeof classroomio.course)[':courseId']['payment-request']['$post'];
export type CreatePaymentRequestResponse = InferResponseType<CreatePaymentRequestRequest>;
export type CreatePaymentRequestSuccess = Extract<CreatePaymentRequestResponse, { success: true }>;
export type PaymentRequestData = CreatePaymentRequestSuccess['data'];

// Get lesson completion types
export type GetLessonCompletionRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['completion']['$get'];
export type GetLessonCompletionResponse = InferResponseType<GetLessonCompletionRequest> | null;
export type GetLessonCompletionSuccess = Extract<InferResponseType<GetLessonCompletionRequest>, { success: true }>;
export type LessonCompletion = GetLessonCompletionSuccess['data'];

// Update lesson completion types
export type UpdateLessonCompletionRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['completion']['$put'];
export type UpdateLessonCompletionResponse = InferResponseType<UpdateLessonCompletionRequest>;
export type UpdateLessonCompletionSuccess = Extract<UpdateLessonCompletionResponse, { success: true }>;
export type UpdateLessonCompletionData = UpdateLessonCompletionSuccess['data'];

export type GetLessonWatchProgressRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['watch-progress']['$get'];
export type GetLessonWatchProgressSuccess = Extract<
  InferResponseType<GetLessonWatchProgressRequest>,
  { success: true }
>;
export type LessonWatchProgress = GetLessonWatchProgressSuccess['data'];

export type UpdateLessonWatchProgressRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['watch-progress']['$put'];
export type UpdateLessonWatchProgressSuccess = Extract<
  InferResponseType<UpdateLessonWatchProgressRequest>,
  { success: true }
>;
export type LessonWatchProgressUpdate = UpdateLessonWatchProgressSuccess['data'];

// Get lesson history types
export type GetLessonHistoryRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['history']['$get'];
export type GetLessonHistoryResponse = InferResponseType<GetLessonHistoryRequest> | null;
export type GetLessonHistorySuccess = Extract<InferResponseType<GetLessonHistoryRequest>, { success: true }>;
export type LessonHistory = GetLessonHistorySuccess['data'];
export type LessonHistoryRow = LessonHistory['items'][number];
export type RestoreLessonHistoryRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['history']['restore']['$post'];
export type RestoreLessonToEntryRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['history']['restore-lesson']['$post'];
export type UndoLessonChangeSetRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['history']['undo']['$post'];

/**
 * A history row with its timestamps parsed, as the version history panel renders
 * it. One entry is one *editing session*, not one save — `editCount` says how
 * many saves the API coalesced into it.
 */
export interface LessonVersionEntry {
  id: number;
  entryType: LessonHistoryRow['entryType'];
  newContent: string;
  oldContent: string;
  kind: NonNullable<LessonHistoryRow['kind']>;
  label: string | null;
  sessionStartedAt: Date;
  timestamp: Date;
  editCount: number;
  authorName: string | null;
  source: LessonHistoryRow['source'];
  clientName: string | null;
  changeSetId: string | null;
  undoable: boolean;
  changes: LessonHistoryRow['changes'];
  locale: TLocale;
  lessonId: string;
  blockId: string | null;
  /** 1-based position of the block among the lesson's text blocks; null for structure entries and removed blocks. */
  blockNumber: number | null;
  blockCount: number;
  blockRemoved: boolean;
  sharedWithOtherLessons: number;
}

/** Version entries bucketed into calendar days, newest day first. */
export interface LessonVersionDayGroup {
  /** Midnight of the day, used as the group key. */
  dayKey: number;
  versions: LessonVersionEntry[];
}

// Lesson language types
export type GetLessonLanguageRequest =
  (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['language']['$get'];
export type GetLessonLanguageResponse = InferResponseType<GetLessonLanguageRequest> | null;
export type GetLessonLanguageSuccess = Extract<InferResponseType<GetLessonLanguageRequest>, { success: true }>;
export type LessonLanguage = GetLessonLanguageSuccess['data'];

// Exercise types
export type GetExerciseRequest = (typeof classroomio.course)[':courseId']['exercise'][':exerciseId']['$get'];
export type GetExerciseResponse = InferResponseType<GetExerciseRequest> | null;
export type GetExerciseSuccess = Extract<InferResponseType<GetExerciseRequest>, { success: true }>;

type ApiExercise = GetExerciseSuccess['data'];
export type Exercise = Omit<ApiExercise, 'courseId' | 'sectionId' | 'order'>;

// export type UpdateExercisePayload = Omit<ApiExercise, 'courseId' | 'sectionId' | 'order' | 'questions'> & {
//   courseId?: string | null;
//   sectionId?: string | null;
//   order?: number | null;
//   title?: string;
//   description?: string;
//   lessonId?: string;
//   dueBy?: string;
//   questions?: Exercise['questions'];
// };

export type CreateExerciseRequest = (typeof classroomio.course)[':courseId']['exercise']['$post'];
export type CreateExerciseFromTemplateRequest =
  (typeof classroomio.course)[':courseId']['exercise']['from-template']['$post'];

export type CreateExerciseFromTemplateOptions = {
  lessonId?: string;
  sectionId?: string;
  order: number;
  silent?: boolean;
};
export type CreateExerciseFromTemplateResponse = InferResponseType<CreateExerciseFromTemplateRequest>;
export type CreateExerciseFromTemplateSuccess = Extract<CreateExerciseFromTemplateResponse, { success: true }>;
export type CreateExerciseFromTemplateData = CreateExerciseFromTemplateSuccess['data'];

export type UpdateExerciseRequest = (typeof classroomio.course)[':courseId']['exercise'][':exerciseId']['$put'];
export type DeleteExerciseRequest = (typeof classroomio.course)[':courseId']['exercise'][':exerciseId']['$delete'];
export type SubmitExerciseRequest =
  (typeof classroomio.course)[':courseId']['exercise'][':exerciseId']['submission']['$post'];

// Activity types
export type GetActivityRequest = (typeof classroomio.course)[':courseId']['activity'][':activityId']['$get'];
export type GetActivityResponse = InferResponseType<GetActivityRequest> | null;
export type GetActivitySuccess = Extract<InferResponseType<GetActivityRequest>, { success: true }>;
export type GetActivityData = GetActivitySuccess['data'];
export type Activity = GetActivityData['activity'];
export type ActivityEditor = GetActivityData['editor'];

export type CreateActivityRequest = (typeof classroomio.course)[':courseId']['activity']['$post'];
export type CreateActivityResponse = InferResponseType<CreateActivityRequest>;
export type CreateActivitySuccess = Extract<CreateActivityResponse, { success: true }>;
export type CreateActivityData = CreateActivitySuccess['data'];

export type UpdateActivityRequest = (typeof classroomio.course)[':courseId']['activity'][':activityId']['$put'];
export type UpdateActivityResponse = InferResponseType<UpdateActivityRequest>;
export type UpdateActivitySuccess = Extract<UpdateActivityResponse, { success: true }>;
export type UpdateActivityData = UpdateActivitySuccess['data'];

export type DeleteActivityRequest = (typeof classroomio.course)[':courseId']['activity'][':activityId']['$delete'];
export type DeleteActivityResponse = InferResponseType<DeleteActivityRequest>;
export type DeleteActivitySuccess = Extract<DeleteActivityResponse, { success: true }>;
export type DeleteActivityData = DeleteActivitySuccess['data'];

export type LaunchActivityRequest =
  (typeof classroomio.course)[':courseId']['activity'][':activityId']['launch']['$post'];
export type LaunchActivityResponse = InferResponseType<LaunchActivityRequest>;
export type LaunchActivitySuccess = Extract<LaunchActivityResponse, { success: true }>;
export type LaunchActivityData = LaunchActivitySuccess['data'];
export type LaunchActivityResult = LaunchActivityData;
export type LaunchActivityModule = Extract<LaunchActivityData, { available: true }>['units'][number];

export type GetActivityProgressRequest =
  (typeof classroomio.course)[':courseId']['activity'][':activityId']['progress']['$get'];

export type UpdateActivitySettingsRequest =
  (typeof classroomio.course)[':courseId']['activity'][':activityId']['settings']['$put'];
export type UpdateActivitySettingsResponse = InferResponseType<UpdateActivitySettingsRequest>;
export type UpdateActivitySettingsSuccess = Extract<UpdateActivitySettingsResponse, { success: true }>;
export type UpdateActivitySettingsData = UpdateActivitySettingsSuccess['data'];

export type AttachActivityPackageRequest =
  (typeof classroomio.course)[':courseId']['activity'][':activityId']['package']['$put'];
export type AttachActivityPackageResponse = InferResponseType<AttachActivityPackageRequest>;
export type AttachActivityPackageSuccess = Extract<AttachActivityPackageResponse, { success: true }>;
export type AttachActivityPackageData = AttachActivityPackageSuccess['data'];

export type DetachActivityPackageRequest =
  (typeof classroomio.course)[':courseId']['activity'][':activityId']['package']['$delete'];
export type DetachActivityPackageResponse = InferResponseType<DetachActivityPackageRequest>;
export type DetachActivityPackageSuccess = Extract<DetachActivityPackageResponse, { success: true }>;
export type DetachActivityPackageData = DetachActivityPackageSuccess['data'];

export type GetActivityResultsRequest =
  (typeof classroomio.course)[':courseId']['activity'][':activityId']['results']['$get'];
export type GetActivityResultsResponse = InferResponseType<GetActivityResultsRequest>;
export type GetActivityResultsSuccess = Extract<GetActivityResultsResponse, { success: true }>;
export type ActivityResultsLearners = GetActivityResultsSuccess['data'];
export type ActivityResultsLearner = ActivityResultsLearners[number];
export type ActivityResultsSummary = GetActivityResultsSuccess['summary'];
export type ActivityResultsPagination = GetActivityResultsSuccess['pagination'];

export type GetActivityLearnerResultRequest =
  (typeof classroomio.course)[':courseId']['activity'][':activityId']['results'][':profileId']['$get'];
export type GetActivityLearnerResultResponse = InferResponseType<GetActivityLearnerResultRequest>;
export type GetActivityLearnerResultSuccess = Extract<GetActivityLearnerResultResponse, { success: true }>;
export type ActivityLearnerAttempts = GetActivityLearnerResultSuccess['data'];

export type ResetActivityLearnerRequest =
  (typeof classroomio.course)[':courseId']['activity'][':activityId']['results'][':profileId']['reset']['$post'];
export type ResetActivityLearnerResponse = InferResponseType<ResetActivityLearnerRequest>;
export type ResetActivityLearnerSuccess = Extract<ResetActivityLearnerResponse, { success: true }>;
export type ResetActivityLearnerData = ResetActivityLearnerSuccess['data'];

export type CreatePackageRequest = (typeof classroomio.activity.packages)['$post'];
export type CreatePackageResponse = InferResponseType<CreatePackageRequest>;
export type CreatePackageSuccess = Extract<CreatePackageResponse, { success: true }>;
export type CreatePackageData = CreatePackageSuccess['data'];

export type CreatePackageVersionRequest = (typeof classroomio.activity.packages)[':assetId']['versions']['$post'];
export type CreatePackageVersionResponse = InferResponseType<CreatePackageVersionRequest>;
export type CreatePackageVersionSuccess = Extract<CreatePackageVersionResponse, { success: true }>;
export type CreatePackageVersionData = CreatePackageVersionSuccess['data'];

export type ProcessPackageVersionRequest =
  (typeof classroomio.activity.packages)[':assetId']['versions'][':versionId']['process']['$post'];
export type ProcessPackageVersionResponse = InferResponseType<ProcessPackageVersionRequest>;
export type ProcessPackageVersionSuccess = Extract<ProcessPackageVersionResponse, { success: true }>;
export type ProcessPackageVersionData = ProcessPackageVersionSuccess['data'];

export type MakePackageVersionCurrentRequest =
  (typeof classroomio.activity.packages)[':assetId']['versions'][':versionId']['current']['$post'];
export type MakePackageVersionCurrentResponse = InferResponseType<MakePackageVersionCurrentRequest>;
export type MakePackageVersionCurrentSuccess = Extract<MakePackageVersionCurrentResponse, { success: true }>;
export type MakePackageVersionCurrentData = MakePackageVersionCurrentSuccess['data'];

export type GetPackageRequest = (typeof classroomio.activity.packages)[':assetId']['$get'];
export type GetPackageResponse = InferResponseType<GetPackageRequest> | null;
export type GetPackageSuccess = Extract<InferResponseType<GetPackageRequest>, { success: true }>;
export type PackageDetails = GetPackageSuccess['data'];
export type AttachedPackageDetails = Omit<PackageDetails, 'usedBy'>;

export type GetPackageDownloadRequest = (typeof classroomio.activity.packages)[':assetId']['download']['$get'];
export type GetPackageDownloadResponse = InferResponseType<GetPackageDownloadRequest>;
export type GetPackageDownloadSuccess = Extract<GetPackageDownloadResponse, { success: true }>;
export type ActivityTab = 'package' | 'settings' | 'results';

export type PackageDownloadData = GetPackageDownloadSuccess['data'];

export interface PackageFingerprint {
  contentSha256: string | null;
  zipBytes: number | null;
  manifestIdentifier: string | null;
  title: string | null;
  itemIds: string[];
}

export interface PackageJobResult {
  unchanged?: boolean;
  versionId?: string;
}

export type CreateCoursesFromPackagesRequest = (typeof classroomio.activity.courses)['$post'];
export type CreateCoursesFromPackagesResponse = InferResponseType<CreateCoursesFromPackagesRequest>;
export type CreateCoursesFromPackagesSuccess = Extract<
  InferResponseType<CreateCoursesFromPackagesRequest>,
  { success: true }
>;
export type CreatedPackageCourses = CreateCoursesFromPackagesSuccess['data'];

// Newsfeed types
export type ListNewsfeedRequest = (typeof classroomio.course)[':courseId']['newsfeed']['$get'];
export type ListNewsfeedResponse = InferResponseType<ListNewsfeedRequest> | null;
export type ListNewsfeedSuccess = Extract<InferResponseType<ListNewsfeedRequest>, { success: true }>;
export type ListNewsfeedPaginated = ListNewsfeedSuccess['data'];
export type ListNewsfeed = ListNewsfeedPaginated['items'];

export type GetNewsfeedRequest = (typeof classroomio.course)[':courseId']['newsfeed'][':feedId']['$get'];
export type CreateNewsfeedRequest = (typeof classroomio.course)[':courseId']['newsfeed']['$post'];
export type UpdateNewsfeedRequest = (typeof classroomio.course)[':courseId']['newsfeed'][':feedId']['$put'];

export type ReactToNewsfeedRequest = (typeof classroomio.course)[':courseId']['newsfeed'][':feedId']['react']['$put'];
export type ReactToNewsfeedResponse = InferResponseType<ReactToNewsfeedRequest>;
export type ReactToNewsfeedSuccess = Extract<ReactToNewsfeedResponse, { success: true }>;
export type ReactToNewsfeed = ReactToNewsfeedSuccess['data'];

export type DeleteNewsfeedRequest = (typeof classroomio.course)[':courseId']['newsfeed'][':feedId']['$delete'];
export type GetNewsfeedCommentsRequest =
  (typeof classroomio.course)[':courseId']['newsfeed'][':feedId']['comments']['$get'];
export type GetNewsfeedCommentsResponse = InferResponseType<GetNewsfeedCommentsRequest> | null;
export type GetNewsfeedCommentsSuccess = Extract<InferResponseType<GetNewsfeedCommentsRequest>, { success: true }>;
export type NewsfeedCommentsResponse = GetNewsfeedCommentsSuccess['data'];

export type CreateNewsfeedCommentRequest =
  (typeof classroomio.course)[':courseId']['newsfeed'][':feedId']['comment']['$post'];
export type UpdateNewsfeedCommentRequest =
  (typeof classroomio.course)[':courseId']['newsfeed']['comment'][':commentId']['$put'];
export type DeleteNewsfeedCommentRequest =
  (typeof classroomio.course)[':courseId']['newsfeed']['comment'][':commentId']['$delete'];

// Get single newsfeed response types (includes full structure with author)
export type GetNewsfeedResponse = InferResponseType<GetNewsfeedRequest> | null;
export type GetNewsfeedSuccess = Extract<InferResponseType<GetNewsfeedRequest>, { success: true }>;
export type GetNewsfeedData = GetNewsfeedSuccess['data'];

// Extract feed types from API responses
export type Feed = ListNewsfeed[number];

export type NewsfeedComment = NewsfeedCommentsResponse['items'][number];
export type Reaction = NonNullable<Feed['reaction']>;

export type NewsfeedNodeState = {
  depth: number;
  parentId: number | null;
  directReplyCount: number;
  descendantCount: number;
  loadedChildCount: number;
  childCursor: string | null;
  hasMoreChildren: boolean;
  isLoading: boolean;
  isOptimistic: boolean;
};

export type NewsfeedThreadState = {
  rootIds: number[];
  totalRootCount: number;
  totalCommentCount: number;
  hasMore: boolean;
  cursor: string | null;
  isLoading: boolean;
};

export type NewsfeedThreadIngestMode = 'replaceRoots' | 'appendRoots' | 'appendChildren' | 'replaceChildren';

// Attendance types
// Note: Only POST (upsert) route exists, no GET or PUT routes
export type UpsertAttendanceRequest = (typeof classroomio.course)[':courseId']['attendance']['$post'];

// Mark types
export type GetMarksRequest = (typeof classroomio.course)[':courseId']['mark']['$get'];
export type GetMarksResponse = InferResponseType<GetMarksRequest> | null;
export type GetMarksSuccess = Extract<InferResponseType<GetMarksRequest>, { success: true }>;
export type Marks = GetMarksSuccess['data'];

// Submission types — from exercise submissions (mySubmission/allSubmissions)
export type ListExerciseSubmissionsRequest =
  (typeof classroomio.course)[':courseId']['exercise'][':exerciseId']['submissions']['$get'];
export type ListExerciseSubmissionsSuccess = Extract<
  InferResponseType<ListExerciseSubmissionsRequest>,
  { success: true }
>;
export type ExerciseSubmissionsData = ListExerciseSubmissionsSuccess['data'];

/** Submission item with answers, groupmember. Used in exercise submissions UI and ViewMode. */
export type SubmissionListItem = ExerciseSubmissionsData['allSubmissions'][number];

// List submissions for grading types
export type ListSubmissionsForGradingRequest =
  (typeof classroomio.course)[':courseId']['submission']['for-grading']['$get'];
export type ListSubmissionsForGradingResponse = InferResponseType<ListSubmissionsForGradingRequest> | null;
export type ListSubmissionsForGradingSuccess = Extract<
  InferResponseType<ListSubmissionsForGradingRequest>,
  { success: true }
>;
export type SubmissionsForGradingData = ListSubmissionsForGradingSuccess['data'];

// Extract types from SubmissionsForGradingData
export type SubmissionSection = SubmissionsForGradingData['sections'][number];
export type SubmissionItem = SubmissionSection['items'][number];
export type SubmissionIdData = SubmissionsForGradingData['submissionIdData'][string];

export type UpdateSubmissionRequest = (typeof classroomio.course)[':courseId']['submission'][':submissionId']['$put'];
export type DeleteSubmissionRequest =
  (typeof classroomio.course)[':courseId']['submission'][':submissionId']['$delete'];
export type UpdateSubmissionAnswerRequest =
  (typeof classroomio.course)[':courseId']['submission'][':submissionId']['answer']['$put'];
export type UpdateSubmissionGradesRequest =
  (typeof classroomio.course)[':courseId']['submission'][':submissionId']['grades']['$put'];

// Course types
export type CreateCourseRequest = typeof classroomio.course.$post;
export type GetCourseRequest = (typeof classroomio.course)[':courseId']['$get'];
export type GetCourseBySlugRequest = (typeof classroomio.course)['slug'][':slug']['$get'];
export type GetCourseBySlugSuccess = Extract<InferResponseType<GetCourseBySlugRequest>, { success: true }>;
export type GetCourseBySlugData = GetCourseBySlugSuccess['data'];

/** Org snippet returned with course slug payload for org-site flows */
export type CourseSlugPayloadOrg = {
  id: string;
  name: string;
  siteName: string | null;
  theme?: unknown;
};

/** Slug course shape including optional org (RPC unions omit `org` on some branches). */
export type CourseBySlugWithOrg = GetCourseBySlugData & {
  org?: CourseSlugPayloadOrg | null;
};
export type UpdateCourseRequest = (typeof classroomio.course)[':courseId']['$put'];
export type DeleteCourseRequest = (typeof classroomio.course)[':courseId']['$delete'];
export type UpdateCourseContentRequest = (typeof classroomio.course)[':courseId']['content']['$put'];
export type DeleteCourseContentRequest = (typeof classroomio.course)[':courseId']['content']['$delete'];
export type GetCourseProgressRequest = (typeof classroomio.course)[':courseId']['progress']['$get'];
export type GetCertificationEvaluationRequest =
  (typeof classroomio.course)[':courseId']['certification-evaluation']['$get'];
export type GetCertificationEvaluationSuccess = Extract<
  InferResponseType<GetCertificationEvaluationRequest>,
  { success: true }
>;
export type CertificationEvaluationData = GetCertificationEvaluationSuccess['data'];
export type CloneCourseRequest = (typeof classroomio.course)[':courseId']['clone']['$post'];
export type EnrollCourseRequest = (typeof classroomio.course)[':courseId']['enroll']['$post'];

// Course response types
export type GetCourseResponse = InferResponseType<GetCourseRequest> | null;
export type GetCourseSuccess = Extract<InferResponseType<GetCourseRequest>, { success: true }>;

type ApiCourse = GetCourseSuccess['data'];

export type CourseMetadata = (NonNullable<ApiCourse['metadata']> extends object
  ? NonNullable<ApiCourse['metadata']>
  : Record<string, unknown>) & {
  isContentGroupingEnabled?: boolean;
  skills?: string[];
  tools?: string[];
};
export type CourseCertificate =
  NonNullable<ApiCourse['certificate']> extends object
    ? NonNullable<ApiCourse['certificate']>
    : Record<string, unknown>;
export type CourseContent = NonNullable<ApiCourse['content']>;
export type CourseContentSection = CourseContent['sections'][number];
export type CourseContentItem = CourseContent['items'][number];

export type Course = Omit<ApiCourse, 'metadata' | 'lessons' | 'sections' | 'exercises' | 'logo'> & {
  metadata?: CourseMetadata | null;
  certificate?: CourseCertificate | null;
  content: CourseContent;
};

export type UpdateCourseResponse = InferResponseType<UpdateCourseRequest>;
export type UpdateCourseSuccess = Extract<UpdateCourseResponse, { success: true }>;
export type UpdateCourseData = UpdateCourseSuccess['data'];

export type UpdateCourseContentResponse = InferResponseType<UpdateCourseContentRequest>;
export type UpdateCourseContentSuccess = Extract<UpdateCourseContentResponse, { success: true }>;

export type DeleteCourseResponse = InferResponseType<DeleteCourseRequest>;
export type DeleteCourseSuccess = Extract<DeleteCourseResponse, { success: true }>;
export type DeleteCourseData = DeleteCourseSuccess['data'];

export type DeleteCourseContentResponse = InferResponseType<DeleteCourseContentRequest>;
export type DeleteCourseContentSuccess = Extract<DeleteCourseContentResponse, { success: true }>;

export type GetCourseProgressResponse = InferResponseType<GetCourseProgressRequest> | null;
export type GetCourseProgressSuccess = Extract<InferResponseType<GetCourseProgressRequest>, { success: true }>;
export type CourseProgress = GetCourseProgressSuccess['data'];

// Course Members types
export type ListPeopleRequest = (typeof classroomio.course)[':courseId']['members']['$get'];
export type ListPeopleResponse = InferResponseType<ListPeopleRequest> | null;
export type ListPeopleSuccess = Extract<InferResponseType<ListPeopleRequest>, { success: true }>;
export type ListPeopleRequestQuery = NonNullable<InferRequestType<ListPeopleRequest>['query']>;
export type CourseMembers = ListPeopleSuccess['data'];
export type CourseMember = CourseMembers[number];
export type CourseMembersPagination = ListPeopleSuccess['pagination'];
export type ListPeopleQuery = {
  page: number;
  limit: number;
  search?: string;
  roleId?: number;
  sortBy: TCoursePeopleSortBy;
  sortOrder: TCoursePeopleSortOrder;
  progress?: TCoursePeopleProgress;
  membership?: TCoursePeopleMembership;
  enrolledWithin?: TCoursePeopleEnrolledWindow;
  lastLoginBefore?: TCoursePeopleActivityWindow;
  certificateEarned?: boolean;
  source?: PeopleSourceFilter;
};

export type CoursePeopleView =
  | 'all'
  | 'not_started'
  | 'in_progress'
  | 'completed'
  | 'never_logged_in'
  | 'awaiting_certificate';

export type AddPeopleRequest = (typeof classroomio.course)[':courseId']['members']['$post'];
export type AddPeopleResponse = InferResponseType<AddPeopleRequest>;
export type AddPeopleSuccess = Extract<AddPeopleResponse, { success: true }>;
export type AddPeopleData = AddPeopleSuccess['data'];

export type CreateStudentInviteRequest = (typeof classroomio.course)[':courseId']['invites']['$post'];
export type CreateStudentInviteResponse = InferResponseType<CreateStudentInviteRequest>;
export type CreateStudentInviteSuccess = Extract<CreateStudentInviteResponse, { success: true }>;
export type CreateStudentInviteData = CreateStudentInviteSuccess['data'];

/** Payload accepted by `POST /course/:courseId/invites` (the email-invite path). */
export type CreateStudentInvitePayload = {
  preset?: TCourseInvitePreset;
  expiresAt?: string;
  maxUses?: number;
  allowedEmails?: string[];
  allowedDomains?: string[];
  recipientEmails?: string[];
  recipientCsv?: string;
  sendEmail?: boolean;
  metadata?: Record<string, unknown>;
};

export type GetCourseInviteLinkRequest = (typeof classroomio.course)[':courseId']['invites']['link']['$get'];
export type CreateCourseInviteLinkRequest = (typeof classroomio.course)[':courseId']['invites']['link']['$post'];
export type ToggleCourseInviteLinkRequest = (typeof classroomio.course)[':courseId']['invites']['link']['$patch'];
type GetCourseInviteLinkSuccess = Extract<InferResponseType<GetCourseInviteLinkRequest>, { success: true }>;
export type CourseInviteLink = GetCourseInviteLinkSuccess['data'];

export type ListStudentInvitesRequest = (typeof classroomio.course)[':courseId']['invites']['$get'];
export type ListStudentInvitesResponse = InferResponseType<ListStudentInvitesRequest>;
export type ListStudentInvitesSuccess = Extract<ListStudentInvitesResponse, { success: true }>;
export type ListStudentInvitesData = ListStudentInvitesSuccess['data'];
export type StudentInviteListItem = ListStudentInvitesData[number];

export type RevokeStudentInviteRequest =
  (typeof classroomio.course)[':courseId']['invites'][':inviteId']['revoke']['$post'];
export type RevokeStudentInviteResponse = InferResponseType<RevokeStudentInviteRequest>;
export type RevokeStudentInviteSuccess = Extract<RevokeStudentInviteResponse, { success: true }>;
export type RevokeStudentInviteData = RevokeStudentInviteSuccess['data'];

export type ResendCourseInviteRequest = (typeof classroomio.course)[':courseId']['invites']['resend']['$post'];
export type ResendCourseInviteResponse = InferResponseType<ResendCourseInviteRequest>;
export type ResendCourseInviteSuccess = Extract<ResendCourseInviteResponse, { success: true }>;
export type ResendCourseInviteData = ResendCourseInviteSuccess['data'];

export type GetStudentInviteAuditRequest =
  (typeof classroomio.course)[':courseId']['invites'][':inviteId']['audit']['$get'];
export type GetStudentInviteAuditResponse = InferResponseType<GetStudentInviteAuditRequest>;
export type GetStudentInviteAuditSuccess = Extract<GetStudentInviteAuditResponse, { success: true }>;
export type StudentInviteAuditData = GetStudentInviteAuditSuccess['data'];
export type StudentInviteAuditItem = StudentInviteAuditData[number];

export type UpdatePeopleRequest = (typeof classroomio.course)[':courseId']['members'][':memberId']['$put'];
export type UpdatePeopleResponse = InferResponseType<UpdatePeopleRequest>;
export type UpdatePeopleSuccess = Extract<UpdatePeopleResponse, { success: true }>;
export type UpdatePeopleData = UpdatePeopleSuccess['data'];

export type DeletePeopleRequest = (typeof classroomio.course)[':courseId']['members'][':memberId']['$delete'];
export type DeletePeopleResponse = InferResponseType<DeletePeopleRequest>;
export type DeletePeopleSuccess = Extract<DeletePeopleResponse, { success: true }>;
export type DeletePeopleData = DeletePeopleSuccess['data'];

/** The course People roster's source filter ("how did this member reach the course"). */
export type PeopleSourceFilter = NonNullable<ListPeopleRequestQuery['source']>;

export type GetUserCourseAnalyticsRequest =
  (typeof classroomio.course)[':courseId']['members'][':userId']['analytics']['$get'];
export type GetUserCourseAnalyticsResponse = InferResponseType<GetUserCourseAnalyticsRequest>;
export type GetUserCourseAnalyticsSuccess = Extract<GetUserCourseAnalyticsResponse, { success: true }>;
export type UserCourseAnalytics = GetUserCourseAnalyticsSuccess['data'];

export type ResetMemberCourseProgressRequest =
  (typeof classroomio.course)[':courseId']['members'][':memberId']['reset-progress']['$post'];
export type ResetMemberCourseProgressResponse = InferResponseType<ResetMemberCourseProgressRequest>;
export type ResetMemberCourseProgressSuccess = Extract<ResetMemberCourseProgressResponse, { success: true }>;
export type ResetMemberCourseProgressSummary = ResetMemberCourseProgressSuccess['data'];

export type GetCourseComplianceOverviewRequest = (typeof classroomio.course)[':courseId']['compliance']['$get'];
export type GetCourseComplianceOverviewResponse = InferResponseType<GetCourseComplianceOverviewRequest>;
export type GetCourseComplianceOverviewSuccess = Extract<GetCourseComplianceOverviewResponse, { success: true }>;
export type CourseComplianceOverview = GetCourseComplianceOverviewSuccess['data'];
export type CourseComplianceLearner = CourseComplianceOverview['learners'][number];

export type GetLearnerComplianceHistoryRequest =
  (typeof classroomio.course)[':courseId']['compliance']['learners'][':profileId']['$get'];
export type GetLearnerComplianceHistoryResponse = InferResponseType<GetLearnerComplianceHistoryRequest>;
export type GetLearnerComplianceHistorySuccess = Extract<GetLearnerComplianceHistoryResponse, { success: true }>;
export type LearnerComplianceHistory = GetLearnerComplianceHistorySuccess['data'];
export type LearnerComplianceRecord = LearnerComplianceHistory['history'][number];

export type ResetCourseComplianceRequest = (typeof classroomio.course)[':courseId']['compliance']['reset']['$post'];
export type ResetCourseComplianceResponse = InferResponseType<ResetCourseComplianceRequest>;
export type ResetCourseComplianceSuccess = Extract<ResetCourseComplianceResponse, { success: true }>;

export type ExtendCourseComplianceRequest = (typeof classroomio.course)[':courseId']['compliance']['extend']['$post'];
export type ExtendCourseComplianceResponse = InferResponseType<ExtendCourseComplianceRequest>;
export type ExtendCourseComplianceSuccess = Extract<ExtendCourseComplianceResponse, { success: true }>;

export type WaiveCourseComplianceRequest = (typeof classroomio.course)[':courseId']['compliance']['waive']['$post'];
export type WaiveCourseComplianceResponse = InferResponseType<WaiveCourseComplianceRequest>;
export type WaiveCourseComplianceSuccess = Extract<WaiveCourseComplianceResponse, { success: true }>;

// Derived types from Lesson
export type LessonVideoType = NonNullable<Lesson['videos']>[number]['type'];
export type LessonDocument = NonNullable<Lesson['documents']>[number];

export type LessonReadingDensity = 'compact' | 'comfortable' | 'spacious';

// Derived types from Course metadata
export type Tabs = NonNullable<NonNullable<Course['metadata']>['lessonTabsOrder']>[number];
export type Review = NonNullable<NonNullable<Course['metadata']>['reviews']>[number];

/** Submission answer element (from API). Used when formatting answers by question name. */
export type SubmissionAnswer = NonNullable<SubmissionListItem['answers']>[number];

// Exercise template types
export type GetAllTemplatesMetadataRequest = (typeof classroomio.course)[':courseId']['exercise']['template']['$get'];
export type GetAllTemplatesMetadataSuccess = Extract<
  InferResponseType<GetAllTemplatesMetadataRequest>,
  { success: true }
>;
export type GetAllTemplatesMetadataData = GetAllTemplatesMetadataSuccess['data'];

export type GetTemplateByTagRequest =
  (typeof classroomio.course)[':courseId']['exercise']['template']['tag'][':tag']['$get'];
export type GetTemplateByTagSuccess = Extract<InferResponseType<GetTemplateByTagRequest>, { success: true }>;
export type GetTemplateByTagData = GetTemplateByTagSuccess['data'];

export type GetTemplateByIdRequest = (typeof classroomio.course)[':courseId']['exercise']['template'][':id']['$get'];
export type GetTemplateByIdSuccess = Extract<InferResponseType<GetTemplateByIdRequest>, { success: true }>;
export type GetTemplateByIdData = GetTemplateByIdSuccess['data'];

// Presign types
export type DocumentUploadPresignRequest = (typeof classroomio.course)['presign']['document']['upload']['$post'];
export type DocumentUploadPresignSuccess = Extract<InferResponseType<DocumentUploadPresignRequest>, { success: true }>;

export type DocumentDownloadPresignRequest = (typeof classroomio.course)['presign']['document']['download']['$post'];
export type DocumentDownloadPresignSuccess = Extract<
  InferResponseType<DocumentDownloadPresignRequest>,
  { success: true }
>;

export type VideoUploadPresignRequest = (typeof classroomio.course)['presign']['video']['upload']['$post'];
export type VideoUploadPresignSuccess = Extract<InferResponseType<VideoUploadPresignRequest>, { success: true }>;

export type VideoDownloadPresignRequest = (typeof classroomio.course)['presign']['video']['download']['$post'];
export type VideoDownloadPresignSuccess = Extract<InferResponseType<VideoDownloadPresignRequest>, { success: true }>;

export type VideoRecordingUploadInitRequest =
  (typeof classroomio.course)[':courseId']['exercise'][':exerciseId']['question'][':questionId']['video-recording']['upload']['init']['$post'];
export type VideoRecordingUploadCompleteRequest =
  (typeof classroomio.course)[':courseId']['exercise'][':exerciseId']['question'][':questionId']['video-recording']['upload']['complete']['$post'];
export type VideoRecordingPlaybackRequest =
  (typeof classroomio.course)[':courseId']['exercise'][':exerciseId']['submission'][':submissionId']['question'][':questionId']['video-recording']['playback']['$get'];

// Add-courses picker types (cohort and learning path share one response shape)
export type GetCohortAddableCoursesRequest = (typeof classroomio.cohort)[':cohortId']['available-courses']['$get'];
export type GetPathAddableCoursesRequest =
  (typeof classroomio)['learning-path'][':pathId']['available-courses']['$get'];
export type AddableCoursesSuccess = Extract<InferResponseType<GetCohortAddableCoursesRequest>, { success: true }>;
export type AddableCourses = AddableCoursesSuccess['data'];
export type AddableCoursesQuery = { page: number; limit: number; search?: string };
/** Which resource the picker adds courses to; decides the endpoint and its exclusions. */
export type CoursePickerSource =
  | { kind: 'cohort'; cohortId: string }
  | { kind: 'learning-path'; pathId: string }
  | { kind: 'template-library' };
export type AvailableTemplatePickerItem = AvailableTemplates[number];

// Public course conversion flow types
export interface ExerciseConversionGroup {
  exerciseId: string;
  exerciseTitle: string;
  questions: Array<{
    questionId: string | number;
    questionTitle: string;
    typeId: number;
  }>;
}

export interface PublicConversionCountdown {
  totalExercises: number;
  resolvedExercises: number;
  remainingExercises: number;
  totalQuestions: number;
  resolvedQuestions: number;
  remainingQuestions: number;
  percentComplete: number;
  isFullyResolved: boolean;
}

export interface PublicConversionPersistedState {
  isActive: boolean;
  courseId: string | null;
  initialOffenders: NonAutoGradableQuestionOffender[];
  offenders: NonAutoGradableQuestionOffender[];
  resolvedExerciseIds: string[];
}

export type ListCourseTemplatesRequest = (typeof classroomio.course)['template']['$get'];
export type ListCourseTemplatesSuccess = Extract<InferResponseType<ListCourseTemplatesRequest>, { success: true }>;
export type CourseTemplateCards = ListCourseTemplatesSuccess['data'];
export type CourseTemplateCard = CourseTemplateCards['org'][number];
export type AccountCourseTemplateCard = CourseTemplateCards['account'][number];

export type SetCourseTemplateSharingRequest = (typeof classroomio.course)['template'][':courseId']['sharing']['$put'];
export type GetTemplatePushPreviewRequest =
  (typeof classroomio.course)['template'][':templateId']['push-preview']['$get'];
export type PushTemplateUpdatesSuccess = Extract<
  InferResponseType<(typeof classroomio.course)['template'][':templateId']['push-updates']['$post']>,
  { success: true }
>['data'];
export type PushTemplateUpdatesRequest =
  (typeof classroomio.course)['template'][':templateId']['push-updates']['$post'];
export type PushTemplateUpdatesCopy = Extract<
  InferResponseType<GetTemplatePushPreviewRequest>,
  { success: true }
>['data']['copies'][number];
export type ListAvailableTemplatesRequest = (typeof classroomio.course)['template']['available']['$get'];
export type AvailableTemplateSuccess = Extract<InferResponseType<ListAvailableTemplatesRequest>, { success: true }>;
export type AvailableTemplates = AvailableTemplateSuccess['data'];

export type PreviewCourseTemplateRequest = (typeof classroomio.course)['template'][':templateId']['preview']['$get'];
export type PreviewCourseTemplateSuccess = Extract<InferResponseType<PreviewCourseTemplateRequest>, { success: true }>;
export type CourseTemplatePreviewSettings = {
  certificate: boolean;
  deadline: string | null;
  sequential: boolean;
  grading: boolean;
  commentsOff: boolean;
  lessonDownload: boolean;
  selfEnrollment: boolean;
  aiTutor: boolean;
  compliance: { months: number; mandatory: boolean } | null;
};
export type CourseTemplatePreview = Omit<PreviewCourseTemplateSuccess['data'], 'settings'> & {
  settings: CourseTemplatePreviewSettings;
  curated: boolean;
};

export type CreateCourseFromTemplateRequest = (typeof classroomio.course)['template'][':templateId']['course']['$post'];
export type DuplicateCourseTemplateRequest =
  (typeof classroomio.course)['template'][':templateId']['duplicate']['$post'];
export type SaveCourseTemplateRequest = (typeof classroomio.course)[':courseId']['template']['$post'];
export type ConvertCourseTemplateRequest = (typeof classroomio.course)[':courseId']['template']['convert']['$post'];
export type DeleteCourseTemplateRequest = (typeof classroomio.course)[':courseId']['$delete'];

export type GetCourseTemplateUpdatesRequest = (typeof classroomio.course)[':courseId']['template-updates']['$get'];
export type GetCourseTemplateUpdatesSuccess = Extract<
  InferResponseType<GetCourseTemplateUpdatesRequest>,
  { success: true }
>;
export type CourseTemplateUpdates = GetCourseTemplateUpdatesSuccess['data'];

export type PullCourseTemplateUpdatesRequest =
  (typeof classroomio.course)[':courseId']['template-updates']['pull']['$post'];

// Live session reminder types
export type ListLiveSessionReminderDeliveriesRequest =
  (typeof classroomio.course)[':courseId']['live-session-reminders']['deliveries']['$get'];
export type ListLiveSessionReminderDeliveriesSuccess = Extract<
  InferResponseType<ListLiveSessionReminderDeliveriesRequest>,
  { success: true }
>;
export type LiveSessionReminderDelivery = ListLiveSessionReminderDeliveriesSuccess['data'][number];
export type LiveSessionReminderDeliveriesPagination = ListLiveSessionReminderDeliveriesSuccess['pagination'];

export type LiveSessionReminderUnit = 'days' | 'hours' | 'minutes';

export type LiveSessionReminderRow = {
  id: string;
  amount: number;
  unit: LiveSessionReminderUnit;
};

export type LiveSessionReminderRowError = 'amount' | 'min' | 'max' | 'duplicate';

export type ReorderCourseContentRequest = (typeof classroomio.course)[':courseId']['content']['reorder']['$put'];
export type SidebarOutlineEntry =
  | { id: string; kind: 'item'; order: number; item: CourseContentItem }
  | {
      id: string;
      kind: 'section';
      order: number;
      section: Omit<CourseContentSection, 'items'>;
      items: SidebarOutlineEntry[];
    };
/** A lesson or exercise as a contents-page drag zone holds it: `id` is the drag key, `contentId` the item id. */
export type ContentDndItem = CourseContentItem & { contentId: string };
export type SidebarDeleteTarget = { kind: 'section'; sectionId: string } | { kind: 'item'; item: CourseContentItem };

export type DocumentUploadStatus = 'queued' | 'uploading' | 'done' | 'error';

export type DocumentUploadItem = {
  id: string;
  file: File;
  status: DocumentUploadStatus;
  progress: number;
  position: number;
  errorMessage: string | null;
};

type LessonBlocksRoute = (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['blocks'];

export type ListLessonBlocksRequest = LessonBlocksRoute['$get'];
export type CreateLessonBlockRequest = LessonBlocksRoute['$post'];
export type AttachLessonBlockRequest = LessonBlocksRoute['attach']['$post'];
export type UpdateLessonPlacementRequest = LessonBlocksRoute['placements'][':placementId']['$patch'];
export type MoveLessonPlacementRequest = LessonBlocksRoute['placements'][':placementId']['move']['$put'];
export type RemoveLessonPlacementRequest = LessonBlocksRoute['placements'][':placementId']['$delete'];
export type UpdateLessonBlockRequest = LessonBlocksRoute[':blockId']['$patch'];
export type UpdateLessonBlockLocaleRequest = LessonBlocksRoute[':blockId']['locale'][':locale']['$put'];
export type DuplicateLessonBlockRequest = LessonBlocksRoute[':blockId']['duplicate']['$post'];

export type GetCourseMemberCertificateRequest =
  (typeof classroomio.course)[':courseId']['certificates'][':memberId']['$get'];
export type CourseMemberCertificateEvents = Extract<
  InferResponseType<GetCourseMemberCertificateRequest>,
  { success: true }
>['data']['events'];

export type CourseOriginKind = 'learning-path' | 'cohort';

export type CourseOrigin = {
  courseId: string;
  kind: CourseOriginKind;
  href: string;
};

export interface CourseLoadFailure {
  attempts: number;
  message: string;
}

export interface CourseFetchError {
  status?: number;
  message: string;
}

export interface GetCourseOptions {
  selectsCourse?: boolean;
  onFetchError?: (fetchError: CourseFetchError) => void;
}

export type GetCertificateRequestStatusRequest =
  (typeof classroomio.course)[':courseId']['certificate']['request']['$get'];
export type CreateCertificateRequestRequest =
  (typeof classroomio.course)[':courseId']['certificate']['request']['$post'];
export type ListCertificateRequestsRequest =
  (typeof classroomio.course)[':courseId']['certificate']['requests']['$get'];
export type ListCertificateRequestsSuccess = Extract<
  InferResponseType<ListCertificateRequestsRequest>,
  { success: true }
>;
export type CourseCertificateRequest = ListCertificateRequestsSuccess['data'][number];
export type CourseCertificateRequestsPagination = ListCertificateRequestsSuccess['pagination'];
/** Which order a teacher reads a shuffled submission in: as written, or as the student saw it. */
export type OrderView = 'authored' | 'seen';
