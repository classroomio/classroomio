import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import { hasErrorCode } from '$lib/utils/services/api/errors';
import { ErrorCodes } from '@cio/utils/constants';
import type {
  CreateSitePostBody,
  CreateSitePostPreviewTokenRequest,
  CreateSitePostRequest,
  DeleteSitePostRequest,
  GetSitePostRequest,
  ListSitePostsQuery,
  ListSitePostsRequest,
  PublishSitePostRequest,
  SitePostDetail,
  SitePostList,
  SitePostOption,
  UnpublishSitePostRequest,
  UpdateSitePostBody,
  UpdateSitePostRequest,
  UpdateSitePostsSettingsRequest
} from '../utils/types';

const OPTIONS_PAGE_SIZE = 100;

class SitePostsApi extends BaseApiWithErrors {
  list = $state<SitePostList | null>(null);

  async load(query: ListSitePostsQuery = {}) {
    return this.execute<ListSitePostsRequest>({
      requestFn: () => classroomio.site.posts.$get({ query }),
      logContext: 'loading site posts',
      onSuccess: (response) => {
        this.list = response.data;
      },
      onError: (error) => snackbar.error(error.message)
    });
  }

  /**
   * The published posts a Posts block can pick from, newest first. The site's plan gates posts, so a failure is quiet.
   */
  async listPublishedOptions(): Promise<SitePostOption[]> {
    let options: SitePostOption[] = [];

    await this.execute<ListSitePostsRequest>({
      requestFn: () =>
        classroomio.site.posts.$get({ query: { status: 'published', limit: String(OPTIONS_PAGE_SIZE), page: '1' } }),
      logContext: 'loading published posts',
      onSuccess: (response) => {
        options = response.data.items.map((post) => ({ id: post.id, title: post.title }));
      },
      onError: () => {}
    });

    return options;
  }

  async get(postId: string) {
    const result = await this.execute<GetSitePostRequest>({
      requestFn: () => classroomio.site.posts[':postId'].$get({ param: { postId } }),
      logContext: 'loading site post',
      onError: (error) => snackbar.error(error.message)
    });

    return result ? (result.data as unknown as SitePostDetail) : undefined;
  }

  async create(body: CreateSitePostBody) {
    const result = await this.execute<CreateSitePostRequest>({
      requestFn: () => classroomio.site.posts.$post({ json: body }),
      logContext: 'creating site post',
      onError: (error) => {
        this.handleValidationError(error);
        snackbar.error(error.message);
      }
    });

    return result ? (result.data as unknown as SitePostDetail) : undefined;
  }

  async update(postId: string, body: UpdateSitePostBody) {
    const result = await this.execute<UpdateSitePostRequest>({
      requestFn: () => classroomio.site.posts[':postId'].$put({ param: { postId }, json: body }),
      logContext: 'saving site post',
      onSuccess: () => snackbar.success('site.posts.snackbar.saved'),
      onError: (error) => {
        this.handleValidationError(error);

        if (hasErrorCode(error, ErrorCodes.SITE_SLUG_TAKEN)) return;

        snackbar.error(error.message);
      }
    });

    return result ? (result.data as unknown as SitePostDetail) : undefined;
  }

  async publish(postId: string, publishAt?: string) {
    const result = await this.execute<PublishSitePostRequest>({
      requestFn: () => classroomio.site.posts[':postId'].publish.$post({ param: { postId }, json: { publishAt } }),
      logContext: 'publishing site post',
      onSuccess: () => snackbar.success('site.posts.snackbar.published'),
      onError: (error) => snackbar.error(error.message)
    });

    return result ? (result.data as unknown as SitePostDetail) : undefined;
  }

  async unpublish(postId: string) {
    const result = await this.execute<UnpublishSitePostRequest>({
      requestFn: () => classroomio.site.posts[':postId'].unpublish.$post({ param: { postId } }),
      logContext: 'unpublishing site post',
      onSuccess: () => snackbar.success('site.posts.snackbar.unpublished'),
      onError: (error) => snackbar.error(error.message)
    });

    return result ? (result.data as unknown as SitePostDetail) : undefined;
  }

  async remove(postId: string) {
    return this.execute<DeleteSitePostRequest>({
      requestFn: () => classroomio.site.posts[':postId'].$delete({ param: { postId } }),
      logContext: 'deleting site post',
      onSuccess: () => snackbar.success('site.posts.snackbar.deleted'),
      onError: (error) => snackbar.error(error.message)
    });
  }

  async createPreviewToken(postId: string): Promise<string | null> {
    let token: string | null = null;

    await this.execute<CreateSitePostPreviewTokenRequest>({
      requestFn: () => classroomio.site.posts[':postId']['preview-token'].$post({ param: { postId } }),
      logContext: 'creating post preview link',
      onSuccess: (response) => {
        token = response.data.token;
      },
      onError: (error) => snackbar.error(error.message)
    });

    return token;
  }

  async updateHomePath(homePath: string) {
    return this.execute<UpdateSitePostsSettingsRequest>({
      requestFn: () => classroomio.site.posts.settings.$put({ json: { homePath } }),
      logContext: 'saving posts page URL',
      onSuccess: () => snackbar.success('site.posts.snackbar.home_saved'),
      onError: (error) => {
        this.handleValidationError(error);
        snackbar.error(error.message);
      }
    });
  }
}

export const sitePostsApi = new SitePostsApi();
