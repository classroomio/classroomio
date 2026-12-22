import { SvelteMap } from 'svelte/reactivity';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import { DEFAULT_KB_SITE_SETTINGS, ZKbSiteSettings, type TKbSiteSettings } from '@cio/utils/validation/kb';
import type {
  GetKbSiteSettingsRequest,
  GetPublicKbPageRequest,
  GetPublicKbSiteRequest,
  PublicKbPage,
  PublicKbSitePage,
  UpdateKbSiteSettingsRequest
} from '../utils/types';

class KbSiteApi extends BaseApiWithErrors {
  settings = $state<TKbSiteSettings>({ ...DEFAULT_KB_SITE_SETTINGS });
  settingsLoaded = $state(false);
  pages = $state<PublicKbSitePage[]>([]);
  previewPages = new SvelteMap<string, PublicKbPage | null>();
  isSaving = $state(false);

  async loadSettings() {
    await this.execute<GetKbSiteSettingsRequest>({
      requestFn: () => classroomio.kb['site-settings'].$get(),
      logContext: 'loading help center settings',
      onSuccess: (result) => {
        this.settings = result.data;
        this.settingsLoaded = true;
      }
    });
  }

  /** Loads the published pages the preview renders, using the same public endpoint as the academy site. */
  async loadPages(siteName: string) {
    this.previewPages.clear();

    await this.execute<GetPublicKbSiteRequest>({
      requestFn: () => classroomio['org-site'].kb.$get({ query: { siteName } }),
      logContext: 'loading help center pages',
      onSuccess: (result) => {
        this.pages = result.data.pages;
      },
      onError: () => {
        this.pages = [];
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

  async saveSettings(settings: TKbSiteSettings) {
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
        snackbar.success('kb.appearance.saved');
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
