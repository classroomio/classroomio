import { SvelteMap } from 'svelte/reactivity';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import { DEFAULT_KB_SITE_SETTINGS, ZKbSiteSettings, type TKbSiteSettings } from '@cio/utils/validation/kb';
import { resolveKbSiteLandingLink } from '../utils/kb-site-utils';
import type {
  GetKbSiteSettingsRequest,
  KbSiteLandingLink,
  GetPublicKbPageRequest,
  GetPublicKbSiteRequest,
  PublicKbPage,
  PublicKbSite,
  PublicKbSitePage,
  PublicKbSiteSpace,
  UpdateKbSiteSettingsRequest
} from '../utils/types';

class KbSiteApi extends BaseApiWithErrors {
  settings = $state<TKbSiteSettings>({ ...DEFAULT_KB_SITE_SETTINGS });
  settingsLoaded = $state(false);
  pages = $state<PublicKbSitePage[]>([]);
  spaces = $state<PublicKbSiteSpace[]>([]);
  popularPageIds = $state<string[]>([]);
  previewPages = new SvelteMap<string, PublicKbPage | null>();
  isSaving = $state(false);
  readerSite = $state<PublicKbSite | null>(null);
  readerSiteOrgId = $state<string | null>(null);
  landingLink = $state<KbSiteLandingLink | null>(null);
  landingLinkSiteName = $state<string | null>(null);

  async loadSettings() {
    const result = await this.execute<GetKbSiteSettingsRequest>({
      requestFn: () => classroomio.kb['site-settings'].$get(),
      logContext: 'loading help center settings',
      onSuccess: (result) => {
        this.settings = result.data;
        this.settingsLoaded = true;
      }
    });

    return Boolean(result);
  }

  /** Loads the published pages the preview renders, using the same public endpoint as the academy site. */
  async loadPages(siteName: string) {
    this.previewPages.clear();

    await this.execute<GetPublicKbSiteRequest>({
      requestFn: () => classroomio['org-site'].kb.$get({ query: { siteName } }),
      logContext: 'loading help center pages',
      onSuccess: (result) => {
        this.pages = result.data.pages;
        this.spaces = result.data.spaces;
        this.popularPageIds = result.data.popularPageIds;
      },
      onError: () => {
        this.pages = [];
        this.spaces = [];
        this.popularPageIds = [];
      }
    });
  }

  /**
   * Loads the help site as the signed-in reader sees it, once per organization, so the learner app can link to it.
   * A missing site leaves `readerSite` empty.
   */
  async loadReaderSite(orgId: string, siteName: string) {
    if (this.readerSiteOrgId === orgId) return;

    this.readerSiteOrgId = orgId;
    this.readerSite = null;

    await this.execute<GetPublicKbSiteRequest>({
      requestFn: () => classroomio['org-site'].kb.$get({ query: { siteName } }),
      logContext: 'loading help center for learners',
      onSuccess: (result) => {
        if (this.readerSiteOrgId !== orgId) return;

        this.readerSite = result.data;
      },
      onError: () => {
        if (this.readerSiteOrgId !== orgId) return;

        this.readerSiteOrgId = null;
      }
    });
  }

  /** Loads the help site link the landing page previews show, judged by the same rule as the live site. */
  async loadLandingLink(siteName: string) {
    if (this.landingLinkSiteName !== siteName) {
      this.landingLinkSiteName = siteName;
      this.landingLink = null;
    }

    await this.execute<GetPublicKbSiteRequest>({
      requestFn: () => classroomio['org-site'].kb.$get({ query: { siteName } }),
      logContext: 'loading help center link',
      onSuccess: (result) => {
        if (this.landingLinkSiteName !== siteName) return;

        this.landingLink = resolveKbSiteLandingLink(result.data);
      },
      onError: () => {
        if (this.landingLinkSiteName !== siteName) return;

        this.landingLink = null;
      }
    });
  }

  async loadPreviewPage(siteName: string, kbPageSlug: string) {
    if (this.previewPages.has(kbPageSlug)) return;

    await this.execute<GetPublicKbPageRequest>({
      requestFn: () => classroomio['org-site'].kb[':kbPageSlug'].$get({ param: { kbPageSlug }, query: { siteName } }),
      logContext: 'loading help center preview page',
      onSuccess: (result) => {
        this.previewPages.set(kbPageSlug, result.data);
      },
      onError: () => {
        this.previewPages.set(kbPageSlug, null);
      }
    });
  }

  async saveSettings(settings: TKbSiteSettings, savedMessage = 'kb.appearance.saved') {
    const parsed = ZKbSiteSettings.safeParse(settings);
    if (!parsed.success) {
      snackbar.error('kb.appearance.save_invalid');
      return false;
    }

    this.isSaving = true;
    const result = await this.execute<UpdateKbSiteSettingsRequest>({
      requestFn: () => classroomio.kb['site-settings'].$put({ json: parsed.data }),
      logContext: 'saving help center settings',
      onSuccess: (response) => {
        this.settings = response.data;
        snackbar.success(savedMessage);
      },
      onError: (error) => {
        snackbar.error(error.message);
      }
    });
    this.isSaving = false;

    return Boolean(result);
  }
}

export const kbSiteApi = new KbSiteApi();
