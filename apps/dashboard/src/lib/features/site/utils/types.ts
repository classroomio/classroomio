import { classroomio, type InferRequestType, type InferResponseType } from '$lib/utils/services/api';
import type {
  TSiteImage,
  TSiteBlock,
  TSiteChrome,
  TSiteColumn,
  TSitePageDocument,
  TSitePageSeo,
  TSiteSection,
  TSiteTheme
} from '@cio/utils/validation/site';

export type InsertTarget = { columnId: string; index: number } | { sectionIndex: number };

export type NodeLocation =
  | { kind: 'section'; node: TSiteSection; sectionIndex: number }
  | { kind: 'column'; node: TSiteColumn; sectionIndex: number; columnIndex: number }
  | { kind: 'block'; node: TSiteBlock; sectionIndex: number; columnIndex: number; blockIndex: number };

export type SiteStyleKey = 'background' | 'paddingY' | 'width' | 'animation' | 'decoration' | 'layout';

export type GetSiteRequest = typeof classroomio.site.$get;
export type GetSiteSuccess = Extract<InferResponseType<GetSiteRequest>, { success: true }>;
export type SiteOverview = GetSiteSuccess['data'];
export type SitePageSummary = SiteOverview['pages'][number];

export type EnableSiteBuilderRequest = typeof classroomio.site.enable.$post;
export type EnableSiteBuilderBody = NonNullable<InferRequestType<EnableSiteBuilderRequest>['json']>;

export type ApplySiteTemplateRequest = typeof classroomio.site.templates.apply.$post;
export type ApplySiteTemplateBody = InferRequestType<ApplySiteTemplateRequest>['json'];

export type UpdateSiteThemeRequest = typeof classroomio.site.theme.$put;
export type UpdateSiteChromeRequest = typeof classroomio.site.chrome.$put;

export type GetSiteChecksRequest = typeof classroomio.site.checks.$get;
export type GetSiteChecksSuccess = Extract<InferResponseType<GetSiteChecksRequest>, { success: true }>;
export type SiteChecks = GetSiteChecksSuccess['data'];
export type SiteCheck = SiteChecks['errors'][number];

export type PublishSiteRequest = typeof classroomio.site.publish.$post;
export type PublishSiteSuccess = Extract<InferResponseType<PublishSiteRequest>, { success: true }>;
export type PublishSiteBody = NonNullable<InferRequestType<PublishSiteRequest>['json']>;

export type ListSiteRevisionsRequest = typeof classroomio.site.revisions.$get;
export type ListSiteRevisionsSuccess = Extract<InferResponseType<ListSiteRevisionsRequest>, { success: true }>;
export type SiteRevision = ListSiteRevisionsSuccess['data']['items'][number];

export type RestoreSiteRevisionRequest = (typeof classroomio.site.revisions)[':revisionId']['restore']['$post'];
export type RestoreSiteRevisionBody = NonNullable<InferRequestType<RestoreSiteRevisionRequest>['json']>;

export type ListSiteRedirectsRequest = typeof classroomio.site.redirects.$get;
export type ListSiteRedirectsSuccess = Extract<InferResponseType<ListSiteRedirectsRequest>, { success: true }>;
export type ReplaceSiteRedirectsRequest = typeof classroomio.site.redirects.$put;
export type SiteRedirectRecord = ListSiteRedirectsSuccess['data']['redirects'][number];

export type CreateSitePreviewTokenRequest = (typeof classroomio.site)['preview-token']['$post'];
export type CreateSitePreviewTokenSuccess = Extract<
  InferResponseType<CreateSitePreviewTokenRequest>,
  { success: true }
>;

export type CreateSitePageRequest = typeof classroomio.site.pages.$post;
export type CreateSitePageBody = NonNullable<InferRequestType<CreateSitePageRequest>['json']>;
export type GetSitePageRequest = (typeof classroomio.site.pages)[':pageId']['$get'];
export type GetSitePageSuccess = Extract<InferResponseType<GetSitePageRequest>, { success: true }>;
export type SitePageDetailRecord = GetSitePageSuccess['data'];
export type SaveSitePageDraftRequest = (typeof classroomio.site.pages)[':pageId']['$put'];
export type UpdateSitePageSettingsRequest = (typeof classroomio.site.pages)[':pageId']['settings']['$put'];
export type UpdateSitePageSettingsBody = NonNullable<InferRequestType<UpdateSitePageSettingsRequest>['json']>;
export type DeleteSitePageRequest = (typeof classroomio.site.pages)[':pageId']['$delete'];
export type ReplaceSiteBlockItemsRequest =
  (typeof classroomio.site.pages)[':pageId']['blocks'][':blockId']['items']['$put'];
export type ReplaceSiteBlockPostItemsRequest =
  (typeof classroomio.site.pages)[':pageId']['blocks'][':blockId']['post-items']['$put'];
export type SiteBlockItemKind = 'course' | 'post';

export type ListSitePostsRequest = typeof classroomio.site.posts.$get;
export type ListSitePostsSuccess = Extract<InferResponseType<ListSitePostsRequest>, { success: true }>;
export type SitePostList = ListSitePostsSuccess['data'];
export type SitePostSummaryRecord = SitePostList['items'][number];
export type ListSitePostsQuery = NonNullable<InferRequestType<ListSitePostsRequest>['query']>;
export type GetSitePostRequest = (typeof classroomio.site.posts)[':postId']['$get'];
export type GetSitePostSuccess = Extract<InferResponseType<GetSitePostRequest>, { success: true }>;
export type SitePostDetailRecord = GetSitePostSuccess['data'];
export type CreateSitePostRequest = typeof classroomio.site.posts.$post;
export type CreateSitePostBody = NonNullable<InferRequestType<CreateSitePostRequest>['json']>;
export type UpdateSitePostRequest = (typeof classroomio.site.posts)[':postId']['$put'];
export type UpdateSitePostBody = NonNullable<InferRequestType<UpdateSitePostRequest>['json']>;
export type PublishSitePostRequest = (typeof classroomio.site.posts)[':postId']['publish']['$post'];
export type UnpublishSitePostRequest = (typeof classroomio.site.posts)[':postId']['unpublish']['$post'];
export type DeleteSitePostRequest = (typeof classroomio.site.posts)[':postId']['$delete'];
export type CreateSitePostPreviewTokenRequest = (typeof classroomio.site.posts)[':postId']['preview-token']['$post'];
export type UpdateSitePostsSettingsRequest = typeof classroomio.site.posts.settings.$put;

export type SitePostStatus = 'draft' | 'scheduled' | 'published';

export type SitePostSummary = Omit<SitePostSummaryRecord, 'cover'> & { cover: TSiteImage | null };

export type SitePostDetail = Omit<SitePostDetailRecord, 'cover' | 'seo'> & {
  cover: TSiteImage | null;
  seo: TSitePageSeo;
};

export type SitePostOption = { id: string; title: string };

export type ListSiteFormSubmissionsRequest = typeof classroomio.site.forms.submissions.$get;
export type ListSiteFormSubmissionsSuccess = Extract<
  InferResponseType<ListSiteFormSubmissionsRequest>,
  { success: true }
>;
export type SiteFormSubmission = ListSiteFormSubmissionsSuccess['data']['items'][number];
export type ListSiteFormSubmissionsQuery = NonNullable<InferRequestType<ListSiteFormSubmissionsRequest>['query']>;

export type SitePageDetail = Omit<SitePageDetailRecord, 'draftDocument' | 'seo'> & {
  draftDocument: TSitePageDocument;
  seo: TSitePageSeo;
};

export type SiteEditorTheme = TSiteTheme;
export type SiteEditorChrome = TSiteChrome;

export type SaveDraftResult =
  | { status: 'saved'; draftVersion: number }
  | { status: 'conflict' }
  | { status: 'offline' }
  | { status: 'invalid'; message: string }
  | { status: 'error'; message: string };

export type SaveBlockItemsResult = { ok: true } | { ok: false; message: string };

export type SiteAutosaveStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'conflict' | 'error';

export type SiteDevice = 'desktop' | 'tablet' | 'mobile';

export type SiteRailPanel = 'add' | 'layers' | 'pages' | 'theme' | 'navigation' | 'assets';

export type SitePreviewPayload = {
  theme: TSiteTheme;
  chrome: TSiteChrome;
  page: { id: string; document: TSitePageDocument } | null;
  data: Record<string, SitePreviewBlockData>;
};

export type SitePreviewCard = {
  id: string;
  slug: string;
  title: string;
  description: string;
  imageUrl: string | null;
  type: string | null;
  cost: number | null;
  currency: string;
  lessonCount: number;
  tags: Array<{ name: string; slug: string }>;
  rating: number | null;
  reviewCount: number;
};

export type SitePreviewBlockData =
  | { kind: 'courses'; courses: SitePreviewCard[] }
  | {
      kind: 'reviews';
      reviews: Array<{
        id: number;
        name: string;
        avatarUrl: string;
        rating: number;
        description: string;
        createdAt: number;
      }>;
    }
  | { kind: 'instructors'; instructors: Array<{ profileId: string; fullname: string; avatarUrl: string | null }> }
  | { kind: 'stats'; stats: Partial<Record<'learners' | 'courses' | 'certificates' | 'rating', number>> };

export type SiteHistoryEntry = {
  label: string;
  before: TSitePageDocument;
  after: TSitePageDocument;
  coalesceKey?: string;
  at: number;
};

export type SiteLocalBackup = { document: TSitePageDocument; version: number; savedAt: number };

export type SiteBackupStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type SiteEditorStoreOptions = {
  pageId: string;
  document: TSitePageDocument;
  version: number;
  blockItems?: Record<string, string[]>;
  save: (pageId: string, document: TSitePageDocument, expectedVersion: number) => Promise<SaveDraftResult>;
  saveBlockItems?: (
    pageId: string,
    blockId: string,
    ids: string[],
    kind: SiteBlockItemKind
  ) => Promise<SaveBlockItemsResult>;
  storage?: SiteBackupStorage | null;
  debounceMs?: number;
  retryMs?: number;
  maxHistory?: number;
  coalesceWindowMs?: number;
};

export type { TPublicSiteCoursePayload as SitePreviewCoursePayload } from '@cio/utils/validation/site';

export type SiteCourseOption = {
  id: string;
  slug: string;
  title: string;
  imageUrl: string | null;
  isPublished: boolean;
};

export type SiteEditorZoom = 'fit' | 50 | 75 | 100;

export type SiteInlineEdit = {
  id: string;
  prop: string;
  mode: 'inline' | 'rich';
  html: string;
  rect: { top: number; left: number; width: number; height: number };
  styles: {
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    lineHeight: string;
    letterSpacing: string;
    textAlign: string;
    textTransform: string;
    color: string;
  };
};
