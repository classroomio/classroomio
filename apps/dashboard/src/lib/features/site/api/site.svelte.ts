import { get } from 'svelte/store';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import { currentOrg, orgs } from '$lib/utils/store/org';
import { buildSiteConversionCopy } from '../utils/conversion-copy';
import type { TReplaceSiteRedirects, TSiteChrome, TSiteTheme } from '@cio/utils/validation/site';
import type {
  ApplySiteTemplateBody,
  ApplySiteTemplateRequest,
  CreateSitePreviewTokenRequest,
  EnableSiteBuilderRequest,
  GetSiteChecksRequest,
  GetSiteRequest,
  ListSiteRedirectsRequest,
  ListSiteRevisionsRequest,
  PublishSiteBody,
  PublishSiteRequest,
  ReplaceSiteRedirectsRequest,
  RestoreSiteRevisionBody,
  RestoreSiteRevisionRequest,
  SiteChecks,
  SiteOverview,
  SiteRedirectRecord,
  SiteRevision,
  UpdateSiteChromeRequest,
  UpdateSiteThemeRequest
} from '../utils/types';

class SiteApi extends BaseApiWithErrors {
  overview = $state<SiteOverview | null>(null);
  checks = $state<SiteChecks | null>(null);
  revisions = $state<SiteRevision[] | null>(null);
  hasMoreRevisions = $state(false);
  redirects = $state<SiteRedirectRecord[] | null>(null);
  isPublishing = $state(false);

  async load() {
    return this.execute<GetSiteRequest>({
      requestFn: () => classroomio.site.$get(),
      logContext: 'loading site',
      onSuccess: (response) => {
        this.overview = response.data;
      },
      onError: (error) => snackbar.error(error.message)
    });
  }

  async enable() {
    const organizationId = get(currentOrg).id;

    return this.execute<EnableSiteBuilderRequest>({
      requestFn: () => classroomio.site.enable.$post({ json: { copy: buildSiteConversionCopy() } }),
      logContext: 'enabling site builder',
      onSuccess: () => {
        const withSiteBuilder = <TOrg extends { settings?: object | null }>(org: TOrg): TOrg => ({
          ...org,
          settings: { ...org.settings, siteBuilder: { enabled: true } }
        });

        currentOrg.update(withSiteBuilder);
        orgs.update((allOrgs) => allOrgs.map((org) => (org.id === organizationId ? withSiteBuilder(org) : org)));
      },
      onError: (error) => snackbar.error(error.message)
    });
  }

  async applyTemplate(body: ApplySiteTemplateBody) {
    return this.execute<ApplySiteTemplateRequest>({
      requestFn: () => classroomio.site.templates.apply.$post({ json: body }),
      logContext: 'applying site template',
      onSuccess: (response) => {
        if (response.data.replacedPages) {
          void this.load();

          return;
        }

        if (this.overview) this.overview.site.theme = response.data.theme;
      },
      onError: (error) => snackbar.error(error.message)
    });
  }

  async updateTheme(theme: TSiteTheme) {
    return this.execute<UpdateSiteThemeRequest>({
      requestFn: () => classroomio.site.theme.$put({ json: theme }),
      logContext: 'updating site theme',
      onSuccess: (response) => {
        if (this.overview) this.overview.site.theme = response.data.theme;
      },
      onError: (error) => snackbar.error(error.message)
    });
  }

  async updateChrome(chrome: TSiteChrome) {
    return this.execute<UpdateSiteChromeRequest>({
      requestFn: () => classroomio.site.chrome.$put({ json: chrome }),
      logContext: 'updating site chrome',
      onError: (error) => {
        this.handleValidationError(error);
        snackbar.error(error.message);
      }
    });
  }

  async loadChecks() {
    return this.execute<GetSiteChecksRequest>({
      requestFn: () => classroomio.site.checks.$get(),
      logContext: 'running publish checks',
      onSuccess: (response) => {
        this.checks = response.data;
      }
    });
  }

  async publish(input: PublishSiteBody = {}) {
    this.isPublishing = true;

    const result = await this.execute<PublishSiteRequest>({
      requestFn: () => classroomio.site.publish.$post({ json: input }),
      logContext: 'publishing site',
      onSuccess: (response) => {
        if (this.overview) this.overview.site.publishedAt = response.data.publishedAt;
      },
      onError: (error) => snackbar.error(error.message)
    });

    this.isPublishing = false;

    return result;
  }

  async loadRevisions(page = 1, limit = 20) {
    return this.execute<ListSiteRevisionsRequest>({
      requestFn: () => classroomio.site.revisions.$get({ query: { page: String(page), limit: String(limit) } }),
      logContext: 'loading site revisions',
      onSuccess: (response) => {
        this.revisions = page === 1 ? response.data.items : [...(this.revisions ?? []), ...response.data.items];
        this.hasMoreRevisions = response.data.hasMore;
      },
      onError: (error) => snackbar.error(error.message)
    });
  }

  async restoreRevision(revisionId: string, body: RestoreSiteRevisionBody = {}) {
    return this.execute<RestoreSiteRevisionRequest>({
      requestFn: () => classroomio.site.revisions[':revisionId'].restore.$post({ param: { revisionId }, json: body }),
      logContext: 'restoring site revision',
      onError: (error) => snackbar.error(error.message)
    });
  }

  async loadRedirects() {
    return this.execute<ListSiteRedirectsRequest>({
      requestFn: () => classroomio.site.redirects.$get(),
      logContext: 'loading redirects',
      onSuccess: (response) => {
        this.redirects = response.data.redirects;
      }
    });
  }

  async saveRedirects(body: TReplaceSiteRedirects) {
    return this.execute<ReplaceSiteRedirectsRequest>({
      requestFn: () => classroomio.site.redirects.$put({ json: body }),
      logContext: 'saving redirects',
      onSuccess: (response) => {
        this.redirects = response.data.redirects;
      },
      onError: (error) => {
        this.handleValidationError(error);
        snackbar.error(error.message);
      }
    });
  }

  async createPreviewToken(pageId: string) {
    return this.execute<CreateSitePreviewTokenRequest>({
      requestFn: () => classroomio.site['preview-token'].$post({ json: { pageId } }),
      logContext: 'creating preview link',
      onError: (error) => snackbar.error(error.message)
    });
  }
}

export const siteApi = new SiteApi();
