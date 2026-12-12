import { BaseApiWithErrors, classroomio, getRequestBaseUrl } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import { t } from '$lib/utils/functions/translations';
import { hasErrorCode } from '$lib/utils/services/api/errors';
import { ErrorCodes } from '@cio/utils/constants';
import { ZSitePageDocument, type TSitePageDocument } from '@cio/utils/validation/site';
import { describeDraftIssue } from '../utils/draft-issues';
import type {
  CreateSitePageBody,
  CreateSitePageRequest,
  DeleteSitePageRequest,
  GetSitePageRequest,
  ReplaceSiteBlockItemsRequest,
  ReplaceSiteBlockPostItemsRequest,
  SaveBlockItemsResult,
  SiteBlockItemKind,
  SaveDraftResult,
  SaveSitePageDraftRequest,
  SitePageDetail,
  SitePreviewCoursePayload,
  SitePreviewPayload,
  UpdateSitePageSettingsBody,
  UpdateSitePageSettingsRequest
} from '../utils/types';

class SitePageApi extends BaseApiWithErrors {
  async getPage(pageId: string) {
    const result = await this.execute<GetSitePageRequest>({
      requestFn: () => classroomio.site.pages[':pageId'].$get({ param: { pageId } }),
      logContext: 'loading site page',
      onError: (error) => snackbar.error(error.message)
    });

    return result ? (result.data as unknown as SitePageDetail) : undefined;
  }

  async createPage(body: CreateSitePageBody) {
    return this.execute<CreateSitePageRequest>({
      requestFn: () => classroomio.site.pages.$post({ json: body }),
      logContext: 'creating site page',
      onSuccess: () => snackbar.success('site.snackbar.page_created'),
      onError: (error) => {
        this.handleValidationError(error);
        snackbar.error(error.message);
      }
    });
  }

  /**
   * Saves a draft without any snackbar, so autosave can map every outcome onto the editor's status.
   */
  async saveDraft(pageId: string, document: TSitePageDocument, expectedVersion: number): Promise<SaveDraftResult> {
    const validation = ZSitePageDocument.safeParse(document);

    if (!validation.success) {
      const location = describeDraftIssue(document, validation.error);

      const message = location
        ? t.get('site.editor.error.invalid_setting', { location })
        : t.get('site.editor.error.invalid_draft');

      return { status: 'invalid', message };
    }

    let outcome: SaveDraftResult = { status: 'error', message: '' };

    await this.execute<SaveSitePageDraftRequest>({
      requestFn: () =>
        classroomio.site.pages[':pageId'].$put({
          param: { pageId },
          json: { document, expectedVersion }
        }),
      logContext: 'saving site page draft',
      onSuccess: (response) => {
        outcome = { status: 'saved', draftVersion: response.data.draftVersion };
      },
      onError: (error) => {
        if (hasErrorCode(error, ErrorCodes.SITE_DRAFT_CONFLICT)) {
          outcome = { status: 'conflict' };

          return;
        }

        if (error.status === undefined) {
          outcome = { status: 'offline' };

          return;
        }

        outcome =
          error.status === 422
            ? { status: 'invalid', message: error.message }
            : { status: 'error', message: error.message };
      }
    });

    return outcome;
  }

  async updateSettings(pageId: string, body: UpdateSitePageSettingsBody) {
    this.errors = {};

    return this.execute<UpdateSitePageSettingsRequest>({
      requestFn: () => classroomio.site.pages[':pageId'].settings.$put({ param: { pageId }, json: body }),
      logContext: 'updating site page settings',
      onError: (error) => {
        this.handleValidationError(error);
        snackbar.error(error.message);
      }
    });
  }

  async deletePage(pageId: string) {
    return this.execute<DeleteSitePageRequest>({
      requestFn: () => classroomio.site.pages[':pageId'].$delete({ param: { pageId } }),
      logContext: 'deleting site page',
      onSuccess: () => snackbar.success('site.snackbar.page_deleted'),
      onError: (error) => snackbar.error(error.message)
    });
  }

  async replaceBlockItems(
    pageId: string,
    blockId: string,
    ids: string[],
    kind: SiteBlockItemKind = 'course'
  ): Promise<SaveBlockItemsResult> {
    let outcome: SaveBlockItemsResult = { ok: false, message: '' };
    const handlers = {
      onSuccess: () => {
        outcome = { ok: true };
      },
      onError: (error: { message: string }) => {
        outcome = { ok: false, message: error.message };
        snackbar.error(error.message);
      }
    };

    if (kind === 'post') {
      await this.execute<ReplaceSiteBlockPostItemsRequest>({
        requestFn: () =>
          classroomio.site.pages[':pageId'].blocks[':blockId']['post-items'].$put({
            param: { pageId, blockId },
            json: { postIds: ids }
          }),
        logContext: 'saving hand-picked posts',
        ...handlers
      });

      return outcome;
    }

    await this.execute<ReplaceSiteBlockItemsRequest>({
      requestFn: () =>
        classroomio.site.pages[':pageId'].blocks[':blockId'].items.$put({
          param: { pageId, blockId },
          json: { courseIds: ids }
        }),
      logContext: 'saving hand-picked courses',
      ...handlers
    });

    return outcome;
  }

  /**
   * Resolved data blocks for the in-process canvas. This public route is mounted outside the typed client, so it is read
   * with a plain request authorised by the page-scoped preview token.
   */
  async loadPreviewPayload(pageId: string, token: string): Promise<SitePreviewPayload | null> {
    const query = new URLSearchParams({ pageId, token });

    try {
      const response = await fetch(`${getRequestBaseUrl()}/org-site/site/preview?${query}`);

      if (!response.ok) return null;

      const body = (await response.json()) as { success: boolean; data?: SitePreviewPayload };

      return body.success ? (body.data ?? null) : null;
    } catch {
      return null;
    }
  }

  /**
   * The public landing data of one published course, for the course template preview. A plain request because the public
   * route is mounted outside the typed client.
   */
  async loadPreviewCourse(organizationId: string, slug: string): Promise<SitePreviewCoursePayload | null> {
    const query = new URLSearchParams({ organizationId, slug });

    try {
      const response = await fetch(`${getRequestBaseUrl()}/org-site/site/course?${query}`);

      if (!response.ok) return null;

      const body = (await response.json()) as { success: boolean; data?: SitePreviewCoursePayload };

      return body.success ? (body.data ?? null) : null;
    } catch {
      return null;
    }
  }
}

export const sitePageApi = new SitePageApi();
