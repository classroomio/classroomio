export type VisitorAccess = 'teaser' | 'syllabus' | 'preview';

export type PathDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface LearningPathInstructor {
  id: string;
  name: string;
  avatarUrl?: string;
  title?: string;
}

export interface LearningPathTestimonial {
  id: string;
  name: string;
  avatarUrl?: string;
  role?: string;
  quote: string;
}

export interface LearningPathFaq {
  id: string;
  question: string;
  answer: string;
}

export interface LearningPathLanding {
  headline: string;
  subheadline: string;
  visitorAccess: VisitorAccess;
  outcomes: string[];
  skills: string[];
  showInstructors: boolean;
  testimonials: LearningPathTestimonial[];
  showTestimonials: boolean;
  faqs: LearningPathFaq[];
  showFaqs: boolean;
}

export interface LearningPathLessonOutlineItem {
  id: string;
  title: string;
  durationMinutes: number;
  isPreview: boolean;
}

export interface LearningPathExerciseOutlineItem {
  id: string;
  title: string;
  isPreview: boolean;
}

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterGroup {
  id: string;
  label: string;
  options: FilterOption[];
}

import { classroomio, type InferRequestType, type InferResponseType } from '$lib/utils/services/api';
import type {
  TCreateLearningPath,
  TLearningPathListCompletionFilter,
  TLearningPathListEnrollmentFilter,
  TLearningPathListSortBy,
  TLearningPathListSortOrder,
  TLearningPathListStatusFilter,
  TAddLearningPathEnrollmentRule,
  TUpdateLearningPath,
  TUpdateLearningPathCourseInput
} from '@cio/utils/validation/learning-path';
import type { TEnrolledSortBy, TEnrolledSortOrder, TEnrolledStatusFilter } from '@cio/utils/validation/organization';

// RPC Request Types
export type ListLearningPathsRequest = (typeof classroomio)['learning-path']['$get'];
export type CreateLearningPathRequest = (typeof classroomio)['learning-path']['$post'];
export type GetLearningPathDetailRequest = (typeof classroomio)['learning-path'][':pathId']['$get'];
export type UpdateLearningPathRequest = (typeof classroomio)['learning-path'][':pathId']['$put'];
export type DeleteLearningPathRequest = (typeof classroomio)['learning-path'][':pathId']['$delete'];
export type EnrollInLearningPathRequest = (typeof classroomio)['learning-path'][':pathId']['enroll']['$post'];
export type ListPublicLearningPathsRequest = (typeof classroomio.organization)['learning-paths']['public']['$get'];
export type ListPublicLearningPathsSuccess = Extract<
  InferResponseType<ListPublicLearningPathsRequest>,
  { success: true }
>;
export type PublicLearningPathItem = ListPublicLearningPathsSuccess['data']['learningPaths'][number];
export type ListRecommendedLearningPathsRequest =
  (typeof classroomio.organization)['learning-paths']['recommended']['$get'];
export type ListRecommendedLearningPathsSuccess = Extract<
  InferResponseType<ListRecommendedLearningPathsRequest>,
  { success: true }
>;
export type RecommendedLearningPath = ListRecommendedLearningPathsSuccess['data'][number];
export type GetPublicLearningPathRequest = (typeof classroomio)['learning-path']['public'][':slug']['$get'];
export type GetPublicLearningPathSuccess = Extract<InferResponseType<GetPublicLearningPathRequest>, { success: true }>;
export type PublicLearningPathDetail = GetPublicLearningPathSuccess['data'];
export type PublicLearningPathDetailCourse = PublicLearningPathDetail['courses'][number];
export type ExplorePathItem = {
  id: string;
  name: string;
  description: string;
  coverImage?: string | null;
  courseCount: number;
  href: string;
};
export type AddPathCoursesRequest = (typeof classroomio)['learning-path'][':pathId']['courses']['$post'];
export type ReorderPathCoursesRequest = (typeof classroomio)['learning-path'][':pathId']['courses']['order']['$put'];
export type RemovePathCourseRequest =
  (typeof classroomio)['learning-path'][':pathId']['courses'][':courseId']['$delete'];
export type ListPathMembersRequest = (typeof classroomio)['learning-path'][':pathId']['members']['$get'];
export type AddPathMembersRequest = (typeof classroomio)['learning-path'][':pathId']['members']['$post'];
export type RemovePathMemberRequest =
  (typeof classroomio)['learning-path'][':pathId']['members'][':memberId']['$delete'];
export type UpdatePathMemberRoleRequest =
  (typeof classroomio)['learning-path'][':pathId']['members'][':memberId']['$patch'];
export type GetPathAnalyticsRequest = (typeof classroomio)['learning-path'][':pathId']['analytics']['$get'];
export type GetPathMemberDetailRequest =
  (typeof classroomio)['learning-path'][':pathId']['members'][':personId']['$get'];
export type ListPathMembersRequestQuery = NonNullable<InferRequestType<ListPathMembersRequest>['query']>;
export type GetPathInviteLinkRequest = (typeof classroomio)['learning-path'][':pathId']['invite-link']['$get'];
export type CreatePathInviteLinkRequest = (typeof classroomio)['learning-path'][':pathId']['invite-link']['$post'];
export type TogglePathInviteLinkRequest = (typeof classroomio)['learning-path'][':pathId']['invite-link']['$patch'];
export type ListCourseExercisesRequest =
  (typeof classroomio)['learning-path'][':pathId']['courses'][':courseId']['exercises']['$get'];
export type UpdatePathCourseRequest =
  (typeof classroomio)['learning-path'][':pathId']['courses'][':courseId']['$patch'];
export type MarkPathCourseOpenedRequest =
  (typeof classroomio)['learning-path'][':pathId']['courses'][':courseId']['open']['$post'];
export type SetPathTagsRequest = (typeof classroomio)['learning-path'][':pathId']['tags']['$put'];
export type ListPathEnrollmentRulesRequest =
  (typeof classroomio)['learning-path'][':pathId']['enrollment-rules']['$get'];
export type AddPathEnrollmentRuleRequest =
  (typeof classroomio)['learning-path'][':pathId']['enrollment-rules']['$post'];
export type RemovePathEnrollmentRuleRequest =
  (typeof classroomio)['learning-path'][':pathId']['enrollment-rules'][':ruleId']['$delete'];

// RPC Success Response Types
export type ListLearningPathsSuccess = Extract<InferResponseType<ListLearningPathsRequest>, { success: true }>;
export type CreateLearningPathSuccess = Extract<InferResponseType<CreateLearningPathRequest>, { success: true }>;
export type GetLearningPathDetailSuccess = Extract<InferResponseType<GetLearningPathDetailRequest>, { success: true }>;
export type UpdateLearningPathSuccess = Extract<InferResponseType<UpdateLearningPathRequest>, { success: true }>;
export type DeleteLearningPathSuccess = Extract<InferResponseType<DeleteLearningPathRequest>, { success: true }>;
export type EnrollInLearningPathSuccess = Extract<InferResponseType<EnrollInLearningPathRequest>, { success: true }>;
export type AddPathCoursesSuccess = Extract<InferResponseType<AddPathCoursesRequest>, { success: true }>;
export type ReorderPathCoursesSuccess = Extract<InferResponseType<ReorderPathCoursesRequest>, { success: true }>;
export type RemovePathCourseSuccess = Extract<InferResponseType<RemovePathCourseRequest>, { success: true }>;
export type ListPathMembersSuccess = Extract<InferResponseType<ListPathMembersRequest>, { success: true }>;
export type AddPathMembersSuccess = Extract<InferResponseType<AddPathMembersRequest>, { success: true }>;
/** Queued bulk-add branch of the add-members response; the inline branch is `{ mode: 'completed' }` with counts. */
export type QueuedAddMembersResult = Extract<AddPathMembersSuccess['data'], { mode: 'queued' }>;
export type GetBulkEnrollStatusRequest =
  (typeof classroomio)['learning-path'][':pathId']['bulk-enrollment'][':jobId']['$get'];
export type GetBulkEnrollStatusSuccess = Extract<InferResponseType<GetBulkEnrollStatusRequest>, { success: true }>;
/**
 * Completion value the bulk-enrollment worker returns.
 * Keep in sync with `PathBulkEnrollOutcome` in `@cio/jobs/payloads/learning-path`.
 */
export type BulkEnrollOutcome = {
  requested: number;
  enrolled: number;
  invited: number;
  failed: Array<{ key: string; reason: string }>;
};
/** What an add-members request reported, reduced to what the toast needs. */
export type AddMembersSummary =
  | { kind: 'queued'; jobId: string; requested: number }
  | { kind: 'added'; added: number; invited: number }
  | { kind: 'partial'; added: number; invited: number; notAdded: number };
export type RemovePathMemberSuccess = Extract<InferResponseType<RemovePathMemberRequest>, { success: true }>;
export type GetPathAnalyticsSuccess = Extract<InferResponseType<GetPathAnalyticsRequest>, { success: true }>;
export type GetPathMemberDetailSuccess = Extract<InferResponseType<GetPathMemberDetailRequest>, { success: true }>;
export type GetPathInviteLinkSuccess = Extract<InferResponseType<GetPathInviteLinkRequest>, { success: true }>;
export type CreatePathInviteLinkSuccess = Extract<InferResponseType<CreatePathInviteLinkRequest>, { success: true }>;
export type TogglePathInviteLinkSuccess = Extract<InferResponseType<TogglePathInviteLinkRequest>, { success: true }>;
export type ListCourseExercisesSuccess = Extract<InferResponseType<ListCourseExercisesRequest>, { success: true }>;
export type CourseExerciseOption = Pick<ListCourseExercisesSuccess['data'][number], 'id' | 'title'>;
export type UpdatePathCourseSuccess = Extract<InferResponseType<UpdatePathCourseRequest>, { success: true }>;
export type SetPathTagsSuccess = Extract<InferResponseType<SetPathTagsRequest>, { success: true }>;
export type ListPathEnrollmentRulesSuccess = Extract<
  InferResponseType<ListPathEnrollmentRulesRequest>,
  { success: true }
>;

// Data Models Inferred from API
export type CreateLearningPathData = CreateLearningPathSuccess['data'];
export type UpdateLearningPathData = UpdateLearningPathSuccess['data'];
export type LearningPathSummary = ListLearningPathsSuccess['data'][number];
export type LearningPathsPagination = ListLearningPathsSuccess['pagination'];
export type LearningPathDetail = GetLearningPathDetailSuccess['data'];
export type LearningPathCourseItem = LearningPathDetail['courses'][number];
export type PathDetailRequest = { promise: Promise<LearningPathDetail | null>; courseChangeSeq: number };
// Members endpoint returns a paginated shape: { data, pagination, enrolledTotal }
export type PathMembersPagination = ListPathMembersSuccess['pagination'];
export type PathMembersData = ListPathMembersSuccess['data'];
export type PathMembersEnrolledTotal = ListPathMembersSuccess['enrolledTotal'];
export type LearningPathMemberItem = PathMembersData[number];
export type LearningPathAnalytics = GetPathAnalyticsSuccess['data'];
export type PathAnalyticsSummary = LearningPathAnalytics['summary'];
export type PathAnalyticsFunnelRow = LearningPathAnalytics['funnel'][number];
export type PathAnalyticsStuckItem = LearningPathAnalytics['stuckItems'][number];
export type PathMemberDetail = GetPathMemberDetailSuccess['data'];
export type PathMemberDetailCourse = PathMemberDetail['courses'][number];
export type PathInviteLink = GetPathInviteLinkSuccess['data'];
export type PathCourseRequirement = LearningPathCourseItem['requirement'];
export type PathCourseRequirementKind = PathCourseRequirement['kind'];
export type PathCourseDueKind = LearningPathCourseItem['dueKind'];
export type PathEnrollmentRule = ListPathEnrollmentRulesSuccess['data'][number];
export type PathMemberSource = LearningPathMemberItem['sources'][number];
export type PathMemberSourceKind = PathMemberSource['source'];
export type PathTag = SetPathTagsSuccess['data'][number];

// Input Types Re-exported from Validation Schemas
export type CreateLearningPathInput = Omit<TCreateLearningPath, 'organizationId'> & { organizationId?: string };
export type UpdateLearningPathInput = TUpdateLearningPath;
export type UpdatePathCourseInput = TUpdateLearningPathCourseInput;
export type AddPathEnrollmentRuleInput = TAddLearningPathEnrollmentRule;

/** Values the path Settings form edits, in the shape the form holds them. */
export type PathSettingsFields = {
  name: string;
  description: string;
  coverImage: string;
  welcomeEmailMessage: string;
  slug: string;
  selfEnrollment: boolean;
  sequentialUnlock: boolean;
  isPublished: boolean;
  isPrivate: boolean;
};

// UI & Filter Types
/** View mode for `/paths/[publicId]`: staff builder vs learner hub (`loading` while the org role resolves). */
export type PathViewMode = 'loading' | 'staff' | 'learner';
/** Render state derived from the active mode's fetch result. */
export type PathAccessState = 'loading' | 'ready' | 'not_found' | 'forbidden' | 'error';
/** Inputs for `resolvePathAccessState`: flags from the endpoint the active mode called. */
export interface PathAccessInput {
  isLoaded: boolean;
  isNotFound: boolean;
  isForbidden: boolean;
  loadError: string | null;
}
/** Status filter, derived from the backend `LEARNING_PATH_LIST_STATUS_FILTERS`; `all` sends no status. */
export type StatusFilter = 'all' | TLearningPathListStatusFilter;
/** Enrollment bucket filter, derived from `LEARNING_PATH_LIST_ENROLLMENT_FILTERS`; `all` sends none. */
export type EnrollmentFilter = 'all' | TLearningPathListEnrollmentFilter;
/** Completion-rate filter, derived from `LEARNING_PATH_LIST_COMPLETION_FILTERS`; `all` sends none. */
export type CompletionFilter = 'all' | TLearningPathListCompletionFilter;
/** Sort key, derived from the backend `LEARNING_PATH_LIST_SORT_BY`. */
export type PathSortBy = TLearningPathListSortBy;
/** Sort direction, derived from the backend `LEARNING_PATH_LIST_SORT_ORDERS`. */
export type PathSortOrder = TLearningPathListSortOrder;
export type ViewMode = 'grid' | 'list';

/** URL-driven filters for the org paths listing (page lives in the API query, not here). */
/** My Learning's list filters, as kept in the page URL. */
export interface MyLearningFilters {
  search: string;
  status: TEnrolledStatusFilter;
  sort: TEnrolledSortBy;
  order: TEnrolledSortOrder;
}

export interface PathListFilters {
  search: string;
  status: StatusFilter;
  enrollment: EnrollmentFilter;
  completion: CompletionFilter;
  sort: PathSortBy;
  order: PathSortOrder;
}

/** Learner status filter for the path people table; `all` sends no status to the API. */
export type PathMemberStatusFilter = 'all' | 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

/** UI options for the paginated path members request. */
export type PathMembersListOptions = {
  page: number;
  limit: number;
  status?: Exclude<PathMemberStatusFilter, 'all'>;
  roleId?: number;
  search?: string;
  overdue?: boolean;
  source?: PathMemberSourceKind;
  ruleId?: string;
};

export interface SetupStep {
  id: string;
  title: string;
  description: string;
  actionText: string;
  href: string;
  isCompleted: boolean;
  isCurrent: boolean;
}

/** A translation key plus its placeholder values, for an enrolment-source or group label. */
export type PathMemberSourceLabel = { key: string; values?: { name: string } };
/** How urgent a member's next due date is; `none` means nothing is due. */
export type PathMemberDueTone = 'none' | 'upcoming' | 'due_soon' | 'overdue';

export type UpdatePathSettingsRequest = (typeof classroomio)['learning-path'][':pathId']['settings']['$patch'];

/** Page-local draft of the path Settings form. `tagIds` is saved through the tags endpoint, the rest through update. */
export type PathSettingsDraft = {
  name: string;
  description: string;
  coverImage: string;
  coverImageAlt: string;
  welcomeEmailMessage: string;
  slug: string;
  selfEnrollment: boolean;
  sequentialUnlock: boolean;
  isPublished: boolean;
  isPrivate: boolean;
  isPaused: boolean;
  showAuthors: boolean;
  showDuration: boolean;
  durationMinutesOverride: number | null;
  reminderDaysBefore: number[];
  overdueReminderEveryDays: number;
  overdueReminderLimit: number;
  tagIds: string[];
};
