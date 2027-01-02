import {
  classroomio,
  BaseApiWithErrors,
  apiClient,
  getRequestBaseUrl,
  type InferResponseType
} from '$lib/utils/services/api';
import type { TConvertKbPageToCourse, TCreateKbPageFromBuiltInTemplate } from '@cio/utils/validation/kb';
import { currentOrg, isOrgTeamMember } from '$lib/utils/store/org';
import { readRecentKbPageIds } from '../utils/kb-page-navigation-utils';
import { findRecentKbPageSpaceId, resolveNewKbPageSpaceId } from '../utils/kb-space-utils';
import { applyKbPageMove, type KbPageMove } from '../utils/kb-sidebar-dnd-utils';
import { isListFor, type ListScope } from '$lib/utils/functions/list-scope';
import { shareInFlight } from '$lib/utils/functions/share-in-flight';
import { get } from 'svelte/store';
import type {
  KbPageListItem,
  SidebarKbPageItem,
  TrashedKbPageItem,
  KbPageDetail,
  KbPageUsage,
  KbPageTags,
  KbPageVersionHistory,
  ConvertKbPageToCourseRequest,
  GetKbPageCourseOutlineSourceRequest,
  KbPageCourseOutlineSource,
  ConvertKbPageToTemplateRequest,
  CreateKbPageFromTemplateRequest,
  CreateKbPageRequest,
  DeleteKbPageRequest,
  GetKbPageRequest,
  GetKbPageVersionHistoryRequest,
  GetKbPageTagsRequest,
  ListKbPageTemplatesRequest,
  ListKbPagesRequest,
  ListKbPagesSidebarRequest,
  ListTrashedKbPagesRequest,
  KbPageTemplates,
  KbTemplateDestination,
  KbPageUsageRequest,
  RestoreKbPageVersionRequest,
  UnsetKbPageTemplateRequest,
  UpdateKbPageRequest,
  UpdateKbPageTagsRequest,
  UpdateKbPageVisibilityRequest,
  FavoriteKbPageRequest,
  UnfavoriteKbPageRequest,
  RestoreKbPageRequest,
  PermanentDeleteKbPageRequest,
  GetKbPageSharesRequest,
  ReplaceKbPageSharesRequest,
  CreateKbPageFromBuiltInTemplateRequest,
  KbPageResponseData,
  KbSpace,
  KbSpaceVisibility,
  KbReviewPage,
  KbPageVerificationDuration,
  ListKbSpacesRequest,
  CreateKbSpaceRequest,
  UpdateKbSpaceRequest,
  ReorderKbSpacesRequest,
  ListKbReviewRequest,
  PublishKbPageRequest,
  UnpublishKbPageRequest,
  UpdateKbPageOwnerRequest,
  VerifyKbPageRequest,
  RemoveKbPageVerificationRequest,
  DuplicateKbPageRequest,
  GetKbPageMarkdownRequest
} from '../utils/types';

/** How long a loaded sidebar or review list is reused when a Knowledge Base screen mounts before it is read again. */
const LIST_REUSE_MS = 30_000;

class KbApi extends BaseApiWithErrors {
  private sidebarScope: ListScope | null = null;
  private sidebarLoadedAt = 0;
  private reviewScope: ListScope | null = null;
  private reviewLoadedAt = 0;
  kbPages = $state<KbPageListItem[]>([]);
  sidebarKbPages = $state<SidebarKbPageItem[]>([]);
  isSidebarLoaded = $state(false);
  spaces = $state<KbSpace[]>([]);
  reviewKbPages = $state<KbReviewPage[]>([]);
  isReviewLoaded = $state(false);
  trashedKbPages = $state<TrashedKbPageItem[]>([]);
  templates = $state<KbPageTemplates>([]);
  usage = $state<KbPageUsage | null>(null);
  lastListParams = $state<{
    origin?: 'organization' | 'lesson_capture';
    courseId?: string;
    lessonId?: string;
    search?: string;
    tagId?: string;
    scope?: 'mine' | 'team' | 'all';
  } | null>(null);

  async listKbPages(params?: {
    origin?: 'organization' | 'lesson_capture';
    courseId?: string;
    lessonId?: string;
    search?: string;
    tagId?: string;
    scope?: 'mine' | 'team' | 'all';
  }) {
    const org = get(currentOrg);
    if (!org.id) return;

    this.lastListParams = params ?? null;

    await this.execute<ListKbPagesRequest>({
      requestFn: () =>
        classroomio.kb.$get({
          query: {
            organizationId: org.id,
            origin: params?.origin,
            courseId: params?.courseId,
            lessonId: params?.lessonId,
            search: params?.search,
            tagId: params?.tagId,
            scope: params?.scope
          }
        }),
      onSuccess: (result) => {
        this.kbPages = result.data;
      },
      logContext: 'listKbPages',
      onError: () => {
        this.kbPages = [];
      }
    });
  }

  /**
   * The space a new page goes into for a team member: the open page's, else the last opened page's, else the first
   * space. Students always get a private page.
   */
  newKbPageSpaceId(currentKbPageId: string | null = null) {
    const org = get(currentOrg);
    if (!org.id || !get(isOrgTeamMember)) return null;

    const spaceIds = this.spaces.map((space) => space.id);
    const recentKbPageIds = readRecentKbPageIds(org.id);

    return resolveNewKbPageSpaceId(this.sidebarKbPages, spaceIds, [currentKbPageId, ...recentKbPageIds]);
  }

  /** The space of the open page, else of the last opened page in a space, with no fallback. */
  recentKbPageSpaceId(currentKbPageId: string | null = null) {
    const org = get(currentOrg);
    if (!org.id) return null;

    const spaceIds = this.spaces.map((space) => space.id);
    const recentKbPageIds = readRecentKbPageIds(org.id);

    return findRecentKbPageSpaceId(this.sidebarKbPages, spaceIds, [currentKbPageId, ...recentKbPageIds]);
  }

  /** Shows a title in every sidebar section and page list as soon as it is typed, before the save lands. */
  setSidebarKbPageTitle(kbPageId: string, title: string) {
    for (const kbPage of [...this.sidebarKbPages, ...this.kbPages]) {
      if (kbPage.id === kbPageId && kbPage.title !== title) {
        kbPage.title = title;
      }
    }
  }

  async refreshList() {
    await this.listSidebar();
  }

  async listSidebar() {
    const org = get(currentOrg);
    if (!org.id) return;

    await this.execute<ListKbPagesSidebarRequest>({
      requestFn: () => classroomio.kb.sidebar.$get(),
      onSuccess: (result) => {
        this.sidebarKbPages = result.data;
        this.sidebarScope = { orgId: org.id, query: '' };
        this.sidebarLoadedAt = Date.now();
      },
      logContext: 'listSidebarKbPages',
      onError: () => {
        this.sidebarKbPages = [];
      }
    });
    this.isSidebarLoaded = true;
  }

  /**
   * Loads the sidebar unless this organization's sidebar was read in the last `maxAgeMs`. Concurrent callers share
   * one request. Use `listSidebar` after a change that must show up right away.
   */
  async ensureSidebar(maxAgeMs = LIST_REUSE_MS) {
    const orgId = get(currentOrg).id;
    if (!orgId) return;

    const isFresh = isListFor(this.sidebarScope, { orgId, query: '' }) && Date.now() - this.sidebarLoadedAt < maxAgeMs;
    if (isFresh) return;

    await shareInFlight(`kb-sidebar:${orgId}`, () => this.listSidebar());
  }

  async listTrash() {
    const org = get(currentOrg);
    if (!org.id) return;

    await this.execute<ListTrashedKbPagesRequest>({
      requestFn: () => classroomio.kb.trash.$get(),
      onSuccess: (result) => {
        this.trashedKbPages = result.data;
      },
      logContext: 'listTrashedKbPages',
      onError: () => {
        this.trashedKbPages = [];
      }
    });
  }

  async favoriteKbPage(kbPageId: string) {
    await this.execute<FavoriteKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].favorite.$post({
          param: { kbPageId }
        }),
      logContext: 'favoriteKbPage'
    });
  }

  async unfavoriteKbPage(kbPageId: string) {
    await this.execute<UnfavoriteKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].favorite.$delete({
          param: { kbPageId }
        }),
      logContext: 'unfavoriteKbPage'
    });
  }

  async restoreKbPage(kbPageId: string) {
    let restored = null as KbPageResponseData<RestoreKbPageRequest> | null;

    await this.execute<RestoreKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].restore.$post({
          param: { kbPageId }
        }),
      onSuccess: (result) => {
        restored = result.data ?? null;
      },
      logContext: 'restoreKbPage'
    });

    return restored;
  }

  async permanentDeleteKbPage(kbPageId: string) {
    let deleted = false;

    await this.execute<PermanentDeleteKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].permanent.$delete({
          param: { kbPageId }
        }),
      onSuccess: () => {
        deleted = true;
      },
      logContext: 'permanentDeleteKbPage'
    });

    return deleted;
  }

  async fetchUsage() {
    const org = get(currentOrg);
    if (!org.id) return;

    await this.execute<KbPageUsageRequest>({
      requestFn: () => classroomio.kb.usage.$get(),
      onSuccess: (result) => {
        this.usage = result.data;
      },
      logContext: 'fetchKbPageUsage'
    });
  }

  async getKbPage(kbPageId: string) {
    let kbPage = null as KbPageResponseData<GetKbPageRequest> | null;

    await this.execute<GetKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].$get({
          param: { kbPageId }
        }),
      onSuccess: (result) => {
        kbPage = result.data ?? null;
      },
      logContext: 'getKbPage'
    });

    return kbPage;
  }

  async createOrganizationKbPage(title: string, parentId?: string | null, spaceId?: string | null) {
    const org = get(currentOrg);
    if (!org.id) return null;

    let created = null as KbPageResponseData<CreateKbPageRequest> | null;

    await this.execute<CreateKbPageRequest>({
      requestFn: () =>
        classroomio.kb.$post({
          json: {
            organizationId: org.id,
            title,
            content: '',
            origin: 'organization',
            ...(parentId ? { parentId } : {}),
            ...(spaceId && !parentId ? { spaceId } : {})
          }
        }),
      onSuccess: (result) => {
        created = result.data ?? null;
      },
      logContext: 'createOrganizationKbPage'
    });

    if (created) {
      void this.listSidebar();
    }

    return created;
  }

  async importKbPage(file: File) {
    const org = get(currentOrg);
    if (!org.id) return null;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await apiClient.request(`${getRequestBaseUrl()}/kb/import`, {
        method: 'POST',
        body: formData,
        credentials: 'include'
      });
      const result = (await response.json()) as { success: boolean; data?: KbPageDetail };

      if (result.success && result.data) {
        return result.data;
      }
    } catch (error) {
      console.error('Error importing page:', error);
    }

    return null;
  }

  async ensureLessonCaptureKbPage(params: { courseId: string; lessonId: string; title: string }) {
    const org = get(currentOrg);
    if (!org.id) return null;

    let existing = null as KbPageListItem | null;

    await this.execute<ListKbPagesRequest>({
      requestFn: () =>
        classroomio.kb.$get({
          query: {
            organizationId: org.id,
            origin: 'lesson_capture',
            courseId: params.courseId,
            lessonId: params.lessonId
          }
        }),
      onSuccess: (result) => {
        existing = result.data[0] ?? null;
      },
      logContext: 'getLessonCaptureKbPage'
    });

    if (existing) {
      return existing;
    }

    let created = null as KbPageResponseData<CreateKbPageRequest> | null;

    await this.execute<CreateKbPageRequest>({
      requestFn: () =>
        classroomio.kb.$post({
          json: {
            organizationId: org.id,
            title: params.title,
            content: '',
            origin: 'lesson_capture',
            courseId: params.courseId,
            lessonId: params.lessonId
          }
        }),
      onSuccess: (result) => {
        created = result.data ?? null;
      },
      logContext: 'createLessonCaptureKbPage'
    });

    return created;
  }

  async updateKbPage(
    kbPageId: string,
    fields: {
      title?: string;
      content?: string;
      isPinned?: boolean;
      parentId?: string | null;
      sortOrder?: number;
      coverImageUrl?: string | null;
    }
  ) {
    let updated = null as KbPageResponseData<UpdateKbPageRequest> | null;

    await this.execute<UpdateKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].$put({
          param: { kbPageId },
          json: fields
        }),
      onSuccess: (result) => {
        updated = result.data ?? null;
      },
      logContext: 'updateKbPage'
    });

    return updated;
  }

  async duplicateKbPage(kbPageId: string, title: string) {
    let duplicated = null as KbPageResponseData<DuplicateKbPageRequest> | null;

    await this.execute<DuplicateKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].duplicate.$post({
          param: { kbPageId },
          json: { title }
        }),
      onSuccess: (result) => {
        duplicated = result.data ?? null;
      },
      logContext: 'duplicateKbPage'
    });

    if (duplicated) {
      void this.listSidebar();
    }

    return duplicated;
  }

  async getKbPageMarkdown(kbPageId: string) {
    let markdown = null as string | null;

    await this.execute<GetKbPageMarkdownRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].markdown.$get({
          param: { kbPageId }
        }),
      onSuccess: (result) => {
        markdown = result.data.markdown;
      },
      logContext: 'getKbPageMarkdown'
    });

    return markdown;
  }

  async getKbPageTags(kbPageId: string) {
    let tags: KbPageTags = [];

    await this.execute<GetKbPageTagsRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].tags.$get({
          param: { kbPageId }
        }),
      onSuccess: (result) => {
        tags = result.data;
      },
      logContext: 'getKbPageTags'
    });

    return tags;
  }

  async updateKbPageTags(kbPageId: string, tagIds: string[]) {
    let tags = null as KbPageTags | null;

    await this.execute<UpdateKbPageTagsRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].tags.$put({
          param: { kbPageId },
          json: { tagIds }
        }),
      onSuccess: (result) => {
        tags = result.data;
      },
      logContext: 'updateKbPageTags'
    });

    return tags;
  }

  async updateKbPageVisibility(kbPageId: string, visibility: 'private' | 'team', spaceId?: string, slug?: string) {
    let updated = null as KbPageResponseData<UpdateKbPageVisibilityRequest> | null;

    await this.execute<UpdateKbPageVisibilityRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].visibility.$put({
          param: { kbPageId },
          json: { visibility, ...(spaceId ? { spaceId } : {}), ...(slug ? { slug } : {}) }
        }),
      onSuccess: (result) => {
        updated = result.data ?? null;
      },
      logContext: 'updateKbPageVisibility'
    });

    return updated;
  }

  async deleteKbPage(kbPageId: string) {
    let deleted = false;

    await this.execute<DeleteKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].$delete({
          param: { kbPageId }
        }),
      onSuccess: () => {
        deleted = true;
        this.refreshPageLists();
      },
      logContext: 'deleteKbPage'
    });

    return deleted;
  }

  async getVersionHistory(kbPageId: string, endRange = 9) {
    let versions: KbPageVersionHistory = [];

    await this.execute<GetKbPageVersionHistoryRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].versions.$get({
          param: { kbPageId },
          query: { endRange: String(endRange) }
        }),
      onSuccess: (result) => {
        versions = result.data;
      },
      logContext: 'getKbPageVersionHistory'
    });

    return versions;
  }

  async listTemplates() {
    const org = get(currentOrg);
    if (!org.id) return;

    await this.execute<ListKbPageTemplatesRequest>({
      requestFn: () => classroomio.kb.templates.$get(),
      onSuccess: (result) => {
        this.templates = result.data;
      },
      logContext: 'listKbPageTemplates',
      onError: () => {
        this.templates = [];
      }
    });
  }

  async convertToTemplate(kbPageId: string) {
    let converted = null as KbPageResponseData<ConvertKbPageToTemplateRequest> | null;

    await this.execute<ConvertKbPageToTemplateRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['convert-to-template'].$post({
          param: { kbPageId }
        }),
      onSuccess: (result) => {
        converted = result.data ?? null;
      },
      logContext: 'convertKbPageToTemplate'
    });

    return converted;
  }

  async unsetTemplate(kbPageId: string) {
    let updated = null as KbPageResponseData<UnsetKbPageTemplateRequest> | null;

    await this.execute<UnsetKbPageTemplateRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['unset-template'].$post({
          param: { kbPageId }
        }),
      onSuccess: (result) => {
        updated = result.data ?? null;
      },
      logContext: 'unsetKbPageTemplate'
    });

    return updated;
  }

  async getCourseOutlineSource(kbPageId: string) {
    let source = null as KbPageCourseOutlineSource | null;

    await this.execute<GetKbPageCourseOutlineSourceRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['convert-to-course'].$get({
          param: { kbPageId }
        }),
      onSuccess: (response) => {
        source = response.data ?? null;
      },
      logContext: 'getKbPageCourseOutlineSource'
    });

    return source;
  }

  async convertToCourse(kbPageId: string, payload: TConvertKbPageToCourse) {
    let result = null as {
      courseId: string;
      courseSlug: string | null;
      lessonCount: number;
      sectionCount: number;
    } | null;

    await this.execute<ConvertKbPageToCourseRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId']['convert-to-course'].$post({
          param: { kbPageId },
          json: payload
        }),
      onSuccess: (response) => {
        result = response.data ?? null;
      },
      logContext: 'convertKbPageToCourse'
    });

    return result;
  }

  async createKbPageFromTemplate(templateKbPageId: string, destination: KbTemplateDestination = {}) {
    const org = get(currentOrg);
    if (!org.id) return null;

    let created = null as KbPageResponseData<CreateKbPageFromTemplateRequest> | null;

    await this.execute<CreateKbPageFromTemplateRequest>({
      requestFn: () =>
        classroomio.kb['from-template'].$post({
          json: {
            organizationId: org.id,
            templateKbPageId,
            ...destination
          }
        }),
      onSuccess: (result) => {
        created = result.data ?? null;
      },
      logContext: 'createKbPageFromTemplate'
    });

    return created;
  }

  async createFromBuiltInTemplate(
    templateId: TCreateKbPageFromBuiltInTemplate['templateId'],
    destination: KbTemplateDestination = {}
  ) {
    const org = get(currentOrg);
    if (!org.id) return null;

    let result = null as KbPageResponseData<CreateKbPageFromBuiltInTemplateRequest> | null;

    await this.execute<CreateKbPageFromBuiltInTemplateRequest>({
      requestFn: () =>
        classroomio.kb['from-built-in-template'].$post({
          json: {
            organizationId: org.id,
            templateId,
            ...destination
          }
        }),
      onSuccess: (response) => {
        result = response.data ?? null;
      },
      logContext: 'createFromBuiltInTemplate'
    });

    return result;
  }

  async getKbPageShares(kbPageId: string) {
    let shares: Extract<InferResponseType<GetKbPageSharesRequest>, { success: true }>['data'] = [];

    await this.execute<GetKbPageSharesRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].shares.$get({
          param: { kbPageId }
        }),
      onSuccess: (response) => {
        shares = response.data;
      },
      logContext: 'getKbPageShares'
    });

    return shares;
  }

  async replaceKbPageShares(kbPageId: string, grants: Array<{ profileId: string; permission: 'read' | 'write' }>) {
    let shares = null as Extract<InferResponseType<ReplaceKbPageSharesRequest>, { success: true }>['data'] | null;

    await this.execute<ReplaceKbPageSharesRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].shares.$put({
          param: { kbPageId },
          json: { grants }
        }),
      onSuccess: (response) => {
        shares = response.data;
      },
      logContext: 'replaceKbPageShares'
    });

    return shares;
  }

  async restoreVersion(kbPageId: string, versionId: number) {
    let restored = null as KbPageResponseData<RestoreKbPageVersionRequest> | null;

    await this.execute<RestoreKbPageVersionRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].versions[':versionId'].restore.$post({
          param: { kbPageId, versionId: String(versionId) }
        }),
      onSuccess: (result) => {
        restored = result.data ?? null;
      },
      logContext: 'restoreKbPageVersion'
    });

    return restored;
  }

  async listSpaces() {
    await this.execute<ListKbSpacesRequest>({
      requestFn: () => classroomio.kb.spaces.$get(),
      onSuccess: (result) => {
        this.spaces = result.data;
      },
      logContext: 'listKbSpaces'
    });
  }

  async createSpace(fields: { name: string; icon?: string | null; visibility: KbSpaceVisibility }) {
    let created = null as KbSpace | null;

    await this.execute<CreateKbSpaceRequest>({
      requestFn: () => classroomio.kb.spaces.$post({ json: fields }),
      onSuccess: (result) => {
        created = result.data;
        this.spaces = [...this.spaces, result.data];
      },
      logContext: 'createKbSpace'
    });

    return created;
  }

  async updateSpace(spaceId: string, fields: { name?: string; icon?: string | null; visibility?: KbSpaceVisibility }) {
    let updated = null as KbSpace | null;

    await this.execute<UpdateKbSpaceRequest>({
      requestFn: () => classroomio.kb.spaces[':spaceId'].$put({ param: { spaceId }, json: fields }),
      onSuccess: (result) => {
        updated = result.data;
        this.spaces = this.spaces.map((space) => (space.id === spaceId ? result.data : space));
      },
      logContext: 'updateKbSpace'
    });

    if (updated) {
      void this.listSidebar();
    }

    return updated;
  }

  /** Shows a sidebar move at once and saves it, then reloads the sidebar so a refused move shows the saved order. */
  async moveKbPage(move: KbPageMove) {
    const placement = move.parentId
      ? { parentId: move.parentId }
      : move.spaceId
        ? { spaceId: move.spaceId }
        : { parentId: null };
    let saved = false;

    this.sidebarKbPages = applyKbPageMove(this.sidebarKbPages, move);

    await this.execute<UpdateKbPageRequest>({
      requestFn: () =>
        classroomio.kb[':kbPageId'].$put({
          param: { kbPageId: move.kbPageId },
          json: { ...placement, sortOrder: move.position }
        }),
      onSuccess: () => {
        saved = true;
      },
      logContext: 'moveKbPage'
    });

    void this.listSidebar();

    return saved;
  }

  /** Shows the new space order at once and saves it; reloads the saved order when saving fails. */
  async reorderSpaces(spaceIds: string[]) {
    const byId = new Map(this.spaces.map((space) => [space.id, space]));
    let saved = false;

    this.spaces = spaceIds.flatMap((spaceId) => byId.get(spaceId) ?? []);

    await this.execute<ReorderKbSpacesRequest>({
      requestFn: () => classroomio.kb.spaces.order.$put({ json: { spaceIds } }),
      onSuccess: (result) => {
        saved = true;
        this.spaces = result.data;
      },
      logContext: 'reorderKbSpaces'
    });

    if (!saved) {
      await this.listSpaces();
    }

    return saved;
  }

  async listReview() {
    const orgId = get(currentOrg).id;

    await this.execute<ListKbReviewRequest>({
      requestFn: () => classroomio.kb.review.$get(),
      onSuccess: (result) => {
        this.reviewKbPages = result.data;
        this.reviewScope = { orgId, query: '' };
        this.reviewLoadedAt = Date.now();
      },
      logContext: 'listKbReview',
      onError: () => {
        this.reviewKbPages = [];
      }
    });
    this.isReviewLoaded = true;
  }

  /**
   * Loads the review list unless this organization's list was read in the last `maxAgeMs`. Concurrent callers share
   * one request. Use `listReview` after a change that must show up right away.
   */
  async ensureReview(maxAgeMs = LIST_REUSE_MS) {
    const orgId = get(currentOrg).id;
    if (!orgId) return;

    const isFresh = isListFor(this.reviewScope, { orgId, query: '' }) && Date.now() - this.reviewLoadedAt < maxAgeMs;
    if (isFresh) return;

    await shareInFlight(`kb-review:${orgId}`, () => this.listReview());
  }

  /** Re-reads the lists that show status, owner and verification after a page changes. */
  private refreshPageLists() {
    void this.listSidebar();
    void this.listReview();
  }

  async publishKbPage(kbPageId: string) {
    let published = null as KbPageResponseData<PublishKbPageRequest> | null;

    await this.execute<PublishKbPageRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].publish.$post({ param: { kbPageId } }),
      onSuccess: (result) => {
        published = result.data;
      },
      logContext: 'publishKbPage'
    });

    if (published) this.refreshPageLists();

    return published;
  }

  async unpublishKbPage(kbPageId: string) {
    let drafted = null as KbPageResponseData<UnpublishKbPageRequest> | null;

    await this.execute<UnpublishKbPageRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].unpublish.$post({ param: { kbPageId } }),
      onSuccess: (result) => {
        drafted = result.data;
      },
      logContext: 'unpublishKbPage'
    });

    if (drafted) this.refreshPageLists();

    return drafted;
  }

  async updateKbPageOwner(kbPageId: string, ownerId: string) {
    let updated = null as KbPageResponseData<UpdateKbPageOwnerRequest> | null;

    await this.execute<UpdateKbPageOwnerRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].owner.$put({ param: { kbPageId }, json: { ownerId } }),
      onSuccess: (result) => {
        updated = result.data;
      },
      logContext: 'updateKbPageOwner'
    });

    if (updated) this.refreshPageLists();

    return updated;
  }

  async verifyKbPage(kbPageId: string, duration: KbPageVerificationDuration) {
    let verified = null as KbPageResponseData<VerifyKbPageRequest> | null;

    await this.execute<VerifyKbPageRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].verification.$put({ param: { kbPageId }, json: { duration } }),
      onSuccess: (result) => {
        verified = result.data;
      },
      logContext: 'verifyKbPage'
    });

    if (verified) this.refreshPageLists();

    return verified;
  }

  async removeKbPageVerification(kbPageId: string) {
    let updated = null as KbPageResponseData<RemoveKbPageVerificationRequest> | null;

    await this.execute<RemoveKbPageVerificationRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].verification.$delete({ param: { kbPageId } }),
      onSuccess: (result) => {
        updated = result.data;
      },
      logContext: 'removeKbPageVerification'
    });

    if (updated) this.refreshPageLists();

    return updated;
  }
}

export const kbApi = new KbApi();
