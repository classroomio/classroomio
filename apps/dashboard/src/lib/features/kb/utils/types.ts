import { classroomio, type InferRequestType, type InferResponseType } from '$lib/utils/services/api';
import type { KbTemplateCategory } from '@cio/utils/constants/kb-page-templates';

export type ListKbPagesRequest = typeof classroomio.kb.$get;
export type ListKbPagesSidebarRequest = typeof classroomio.kb.sidebar.$get;
export type ListTrashedKbPagesRequest = typeof classroomio.kb.trash.$get;
export type KbPageUsageRequest = typeof classroomio.kb.usage.$get;
export type GetKbPageRequest = (typeof classroomio.kb)[':kbPageId']['$get'];
export type CreateKbPageRequest = typeof classroomio.kb.$post;
export type UpdateKbPageRequest = (typeof classroomio.kb)[':kbPageId']['$put'];
export type DeleteKbPageRequest = (typeof classroomio.kb)[':kbPageId']['$delete'];
export type GetKbPageTagsRequest = (typeof classroomio.kb)[':kbPageId']['tags']['$get'];
export type UpdateKbPageTagsRequest = (typeof classroomio.kb)[':kbPageId']['tags']['$put'];
export type UpdateKbPageVisibilityRequest = (typeof classroomio.kb)[':kbPageId']['visibility']['$put'];
export type FavoriteKbPageRequest = (typeof classroomio.kb)[':kbPageId']['favorite']['$post'];
export type UnfavoriteKbPageRequest = (typeof classroomio.kb)[':kbPageId']['favorite']['$delete'];
export type GetKbPageSharesRequest = (typeof classroomio.kb)[':kbPageId']['shares']['$get'];
export type ReplaceKbPageSharesRequest = (typeof classroomio.kb)[':kbPageId']['shares']['$put'];
export type RestoreKbPageRequest = (typeof classroomio.kb)[':kbPageId']['restore']['$post'];
export type PermanentDeleteKbPageRequest = (typeof classroomio.kb)[':kbPageId']['permanent']['$delete'];
export type GetKbPageVersionHistoryRequest = (typeof classroomio.kb)[':kbPageId']['versions']['$get'];
export type RestoreKbPageVersionRequest =
  (typeof classroomio.kb)[':kbPageId']['versions'][':versionId']['restore']['$post'];

export type ListKbSpacesRequest = typeof classroomio.kb.spaces.$get;
export type CreateKbSpaceRequest = typeof classroomio.kb.spaces.$post;
export type UpdateKbSpaceRequest = (typeof classroomio.kb.spaces)[':spaceId']['$put'];
export type ReorderKbSpacesRequest = typeof classroomio.kb.spaces.order.$put;
export type ListKbReviewRequest = typeof classroomio.kb.review.$get;
export type PublishKbPageRequest = (typeof classroomio.kb)[':kbPageId']['publish']['$post'];
export type UnpublishKbPageRequest = (typeof classroomio.kb)[':kbPageId']['unpublish']['$post'];
export type UpdateKbPageOwnerRequest = (typeof classroomio.kb)[':kbPageId']['owner']['$put'];
export type VerifyKbPageRequest = (typeof classroomio.kb)[':kbPageId']['verification']['$put'];
export type RemoveKbPageVerificationRequest = (typeof classroomio.kb)[':kbPageId']['verification']['$delete'];

export type KbSpace = Extract<InferResponseType<ListKbSpacesRequest>, { success: true }>['data'][number];
export type KbSpaceVisibility = KbSpace['visibility'];
export type KbReviewPage = Extract<InferResponseType<ListKbReviewRequest>, { success: true }>['data'][number];
export type KbPageReviewReason = KbReviewPage['reasons'][number];
export type KbPageStatus = 'draft' | 'published';
export type KbPageVerificationDuration = '30d' | '90d' | '180d';

export type ListKbPageTemplatesRequest = (typeof classroomio.kb)['templates']['$get'];
export type CreateKbPageFromTemplateRequest = (typeof classroomio.kb)['from-template']['$post'];
export type KbTemplateDestination = Pick<
  InferRequestType<CreateKbPageFromTemplateRequest>['json'],
  'targetKbPageId' | 'spaceId' | 'keepTitle'
>;
export type CreateKbPageFromBuiltInTemplateRequest = (typeof classroomio.kb)['from-built-in-template']['$post'];
export type ConvertKbPageToTemplateRequest = (typeof classroomio.kb)[':kbPageId']['convert-to-template']['$post'];
export type UnsetKbPageTemplateRequest = (typeof classroomio.kb)[':kbPageId']['unset-template']['$post'];
export type ConvertKbPageToCourseRequest = (typeof classroomio.kb)[':kbPageId']['convert-to-course']['$post'];
export type GetKbPageCourseOutlineSourceRequest = (typeof classroomio.kb)[':kbPageId']['convert-to-course']['$get'];
export type KbPageCourseOutlineSource = Extract<
  InferResponseType<GetKbPageCourseOutlineSourceRequest>,
  { success: true }
>['data'];
export type KbPageCourseOutlinePage = KbPageCourseOutlineSource['root'];
export type DuplicateKbPageRequest = (typeof classroomio.kb)[':kbPageId']['duplicate']['$post'];
export type GetKbPageMarkdownRequest = (typeof classroomio.kb)[':kbPageId']['markdown']['$get'];

export type GetPublicKbPageRequest = (typeof classroomio)['org-site']['kb'][':kbPageSlug']['$get'];
export type GetPublicKbPageSuccess = Extract<InferResponseType<GetPublicKbPageRequest>, { success: true }>;
export type PublicKbPage = GetPublicKbPageSuccess['data'];

export type SendKbPageFeedbackRequest = (typeof classroomio)['org-site']['kb'][':kbPageSlug']['feedback']['$post'];
export type PublicKbRelatedCourse = PublicKbPage['relatedCourses'][number];

export type GetPublicKbSiteRequest = (typeof classroomio)['org-site']['kb']['$get'];
export type GetPublicKbSiteSuccess = Extract<InferResponseType<GetPublicKbSiteRequest>, { success: true }>;
export type PublicKbSite = GetPublicKbSiteSuccess['data'];
export type PublicKbSitePage = PublicKbSite['pages'][number];
export type PublicKbSiteSpace = PublicKbSite['spaces'][number];

/** Where the landing page links to the help site, and the name the help site gives itself. */
export type KbSiteLandingLink = { name: string | null; href: string };

export type SearchPublicKbRequest = (typeof classroomio)['org-site']['kb']['search']['pages']['$get'];
export type SearchPublicKbSuccess = Extract<InferResponseType<SearchPublicKbRequest>, { success: true }>;
export type PublicKbSearchHit = SearchPublicKbSuccess['data'][number];

export type AskKbRequest = typeof classroomio.kb.ask.$post;
export type GetKbAskAvailabilityRequest = typeof classroomio.kb.ask.$get;
export type AskKbSiteRequest = (typeof classroomio)['org-site']['kb']['ask']['$post'];
export type KbAskAnswer = Extract<InferResponseType<AskKbRequest>, { success: true }>['data'];
export type KbAskAnswerPage = KbAskAnswer['sources'][number];

export type GetKbSiteSettingsRequest = (typeof classroomio.kb)['site-settings']['$get'];
export type UpdateKbSiteSettingsRequest = (typeof classroomio.kb)['site-settings']['$put'];

type KbPageBlocksRoute = (typeof classroomio.kb)[':kbPageId']['blocks'];
export type ListKbPageBlocksRequest = KbPageBlocksRoute['$get'];
export type CreateKbPageBlockRequest = KbPageBlocksRoute['$post'];
export type UpdateKbPageBlockRequest = KbPageBlocksRoute[':blockId']['$patch'];
export type UpdateKbPageBlockLocaleRequest = KbPageBlocksRoute[':blockId']['locale'][':locale']['$put'];
export type MoveKbPagePlacementRequest = KbPageBlocksRoute['placements'][':placementId']['move']['$put'];
export type RemoveKbPagePlacementRequest = KbPageBlocksRoute['placements'][':placementId']['$delete'];

export type KbPageTemplates = Extract<InferResponseType<ListKbPageTemplatesRequest>, { success: true }>['data'];

export type KbPageShareVisibility = 'private' | 'team';
export type KbPageListScope = 'mine' | 'team' | 'all';

export type KbPageVersionHistoryItem = Extract<
  InferResponseType<GetKbPageVersionHistoryRequest>,
  { success: true }
>['data'][number];

export type ListKbMentionMembersRequest = (typeof classroomio.kb)['mention-members']['$get'];
export type KbMentionMember = Extract<
  InferResponseType<ListKbMentionMembersRequest>,
  { success: true }
>['data'][number];
export type ListKbPageCommentThreadsRequest = (typeof classroomio.kb)[':kbPageId']['comment-threads']['$get'];
export type CreateKbPageCommentThreadRequest = (typeof classroomio.kb)[':kbPageId']['comment-threads']['$post'];
export type AiKbPageCommentReviewRequest =
  (typeof classroomio.kb)[':kbPageId']['comment-threads']['ai-review']['$post'];
export type CreateKbPageCommentReplyRequest =
  (typeof classroomio.kb)[':kbPageId']['comment-threads'][':threadId']['replies']['$post'];
export type UpdateKbPageCommentThreadRequest =
  (typeof classroomio.kb)[':kbPageId']['comment-threads'][':threadId']['$patch'];
export type UpdateKbPageCommentRequest = (typeof classroomio.kb)[':kbPageId']['comments'][':commentId']['$patch'];
export type DeleteKbPageCommentRequest = (typeof classroomio.kb)[':kbPageId']['comments'][':commentId']['$delete'];

export type KbPageCommentThreads = Extract<
  InferResponseType<ListKbPageCommentThreadsRequest>,
  { success: true }
>['data'];
export type KbPageCommentThread = KbPageCommentThreads[number];
export type KbPageComment = KbPageCommentThread['comments'][number];
export type AiKbPageCommentReviewResult = Extract<
  InferResponseType<AiKbPageCommentReviewRequest>,
  { success: true }
>['data'];

export type KbPageListItem = Extract<InferResponseType<ListKbPagesRequest>, { success: true }>['data'][number];
export type SidebarKbPageItem = Extract<
  InferResponseType<ListKbPagesSidebarRequest>,
  { success: true }
>['data'][number];
export type TrashedKbPageItem = Extract<
  InferResponseType<ListTrashedKbPagesRequest>,
  { success: true }
>['data'][number];

export type KbPageResponseData<TRequest> = Extract<InferResponseType<TRequest>, { success: true }>['data'];

export type KbPageDetail = Extract<InferResponseType<GetKbPageRequest>, { success: true }>['data'];
export type KbPageBacklink = KbPageDetail['linkedFrom'][number];

/** The space a page belongs to. */
export interface KbPageSpaceRef {
  id: string;
  name: string;
  icon?: string | null;
}

export type KbPageMode = 'view' | 'edit';

export interface KbPaletteAction {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

export type KbPageUsage = Extract<InferResponseType<KbPageUsageRequest>, { success: true }>['data'];

export type KbPageTags = Extract<InferResponseType<GetKbPageTagsRequest>, { success: true }>['data'];

export type KbPageVersionHistory = Extract<
  InferResponseType<GetKbPageVersionHistoryRequest>,
  { success: true }
>['data'];

type KbSourcesRoute = (typeof classroomio.kb)['sources'];
export type ListKbSourcesRequest = KbSourcesRoute['$get'];
export type GetKbSourceRequest = KbSourcesRoute[':sourceId']['$get'];
export type UpdateKbSourceRequest = KbSourcesRoute[':sourceId']['$put'];
export type DeleteKbSourceRequest = KbSourcesRoute[':sourceId']['$delete'];
export type ImportKbSourceRequest = KbSourcesRoute[':sourceId']['import']['$post'];
export type SyncKbSourceRequest = KbSourcesRoute[':sourceId']['sync']['$post'];
export type RefreshKbSourceContainersRequest = KbSourcesRoute[':sourceId']['containers']['refresh']['$post'];
export type StartKbSourceOAuthRequest = KbSourcesRoute['oauth']['start']['$post'];
export type CompleteKbSourceOAuthRequest = KbSourcesRoute['oauth']['complete']['$post'];
export type DetachKbPageRequest = KbSourcesRoute['pages'][':kbPageId']['detach']['$post'];

export type KbSourceList = Extract<InferResponseType<ListKbSourcesRequest>, { success: true }>['data'];
export type KbSourceListItem = KbSourceList['sources'][number];
export type KbSourceProviderStatus = KbSourceList['providers'][number];
export type KbSourceDetail = Extract<InferResponseType<GetKbSourceRequest>, { success: true }>['data'];
export type KbSourceContainer = KbSourceDetail['containers'][number];
export type KbSourceRun = KbSourceDetail['runs'][number];
export type KbSourceProvider = KbSourceListItem['provider'];
export type KbSourceSchedule = KbSourceListItem['schedule'];
export type KbPageSyncedFrom = NonNullable<KbPageResponseDataForSync['syncedFrom']>;
type KbPageResponseDataForSync = Extract<InferResponseType<GetKbPageRequest>, { success: true }>['data'];

export type KbSourceDraft = {
  schedule: KbSourceSchedule;
  skipRestricted: boolean;
  flagLessons: boolean;
  containers: { externalId: string; isSynced: boolean; targetSpaceId: string | null }[];
};
export type ListKbPageLessonsRequest = (typeof classroomio.kb)[':kbPageId']['lessons']['$get'];
export type CreateLessonFromKbPageRequest = (typeof classroomio.kb)[':kbPageId']['lessons']['$post'];
export type ConfirmKbPageLessonsRequest = (typeof classroomio.kb)[':kbPageId']['lessons']['confirm']['$post'];
export type KbPageLessons = Extract<InferResponseType<ListKbPageLessonsRequest>, { success: true }>['data'];
export type KbPageCitingLesson = KbPageLessons['lessons'][number];

type LessonKbCitationsRoute = (typeof classroomio.course)[':courseId']['lesson'][':lessonId']['kb-citations'];
export type ListLessonKbCitationsRequest = LessonKbCitationsRoute['$get'];
export type CiteKbPageRequest = LessonKbCitationsRoute['$post'];
export type RemoveLessonKbCitationRequest = LessonKbCitationsRoute[':citationId']['$delete'];
export type MarkLessonKbCitationReviewedRequest = LessonKbCitationsRoute[':citationId']['reviewed']['$post'];
export type UpdateLessonKbCitationRequest = LessonKbCitationsRoute[':citationId']['$patch'];
export type GetLessonKbCitationPageRequest = LessonKbCitationsRoute[':citationId']['page']['$get'];
export type RecordLessonKbPageReadRequest = LessonKbCitationsRoute[':citationId']['read']['$put'];
export type LessonKbCitationPage = Extract<
  InferResponseType<GetLessonKbCitationPageRequest>,
  { success: true }
>['data'];
export type LessonKbCitations = Extract<InferResponseType<ListLessonKbCitationsRequest>, { success: true }>['data'];
export type LessonKbCitation = LessonKbCitations['citations'][number];

export interface KbLessonTargetSection {
  id: string;
  title: string;
}

export type KbTemplatePickerSource = 'built_in' | 'saved';
export type KbTemplatePickerCategory = 'all' | KbTemplateCategory | 'saved';

/** One card in the template picker: a built-in template or a page saved as a template. */
export type KbTemplatePickerItem = {
  key: string;
  source: KbTemplatePickerSource;
  id: string;
  category: KbTemplateCategory | 'saved';
  title: string;
  description: string;
  icon: string | null;
  coverUrl: string | null;
  html: string;
  subPageTitles: string[];
};
