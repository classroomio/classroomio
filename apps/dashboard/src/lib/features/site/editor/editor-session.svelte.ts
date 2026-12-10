import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { coursesApi } from '$features/course/api';
import { currentOrgPath } from '$lib/utils/store/org';
import { get } from 'svelte/store';
import type { TSiteChrome, TSiteTheme } from '@cio/utils/validation/site';
import { siteApi } from '../api/site.svelte';
import { sitePageApi } from '../api/site-page.svelte';
import { sitePostsApi } from '../api/site-posts.svelte';
import { toSiteRenderData } from '../utils/preview-data';
import type {
  CreateSitePageBody,
  SiteAutosaveStatus,
  SiteCourseOption,
  SiteEditorZoom,
  SitePostOption,
  SitePageDetail,
  SitePageSummary,
  SitePreviewPayload,
  SiteRailPanel,
  UpdateSitePageSettingsBody
} from '../utils/types';
import {
  buildSiteCourseTemplateData,
  type SiteCourseTemplateData,
  type SiteRenderData
} from '@cio/ui/custom/site-builder';
import { currentOrg } from '$lib/utils/store/org';
import { SiteEditorStore } from './editor-store.svelte';

const SETTINGS_DEBOUNCE_MS = 800;
const PREVIEW_TOKEN_REFRESH_MS = 60 * 60 * 1000;

/**
 * One open editor: the page draft store plus the site-wide theme and chrome drafts, the page list, the course options for
 * pickers and the editor's view state. Panels read and write everything through this one object.
 */
export class SiteEditorSession {
  store = $state.raw<SiteEditorStore | null>(null);
  page = $state.raw<SitePageDetail | null>(null);
  theme = $state.raw<TSiteTheme>({ preset: 'minimal', overrides: {} });
  chrome = $state.raw<TSiteChrome | null>(null);
  themeStatus = $state<SiteAutosaveStatus>('saved');
  chromeStatus = $state<SiteAutosaveStatus>('saved');
  zoom = $state<SiteEditorZoom>('fit');
  railPanel = $state<SiteRailPanel | null>('add');
  courses = $state.raw<SiteCourseOption[]>([]);
  posts = $state.raw<SitePostOption[]>([]);
  previewData = $state.raw<SiteRenderData>({});
  previewCourseSlug = $state<string | null>(null);
  previewCourse = $state.raw<SiteCourseTemplateData | undefined>(undefined);
  previewToken = $state<string | null>(null);
  previewTokenPageId = $state<string | null>(null);
  previewApiData = $state.raw<SitePreviewPayload['data'] | null>(null);
  isLoading = $state(true);
  loadError = $state<string | null>(null);
  isAssistantOpen = $state(false);
  isAssistantWorking = $state(false);

  pages = $derived<SitePageSummary[]>(siteApi.overview?.pages ?? []);
  isPaid = $derived(siteApi.overview?.plan.isPaid ?? false);
  maxPages = $derived(siteApi.overview?.plan.maxPages ?? 1);
  currentPageSummary = $derived(this.pages.find((summary) => summary.id === this.page?.id) ?? null);
  isSystemPage = $derived(this.page ? this.page.kind !== 'CUSTOM' : false);
  isCourseTemplate = $derived(this.page?.kind === 'COURSE_TEMPLATE');
  previewCourseOptions = $derived(this.courses.filter((course) => course.slug && course.isPublished));

  private savedTheme: TSiteTheme = { preset: 'minimal', overrides: {} };
  private themeTimer: ReturnType<typeof setTimeout> | null = null;
  private chromeTimer: ReturnType<typeof setTimeout> | null = null;
  private previewTokenIssuedAt = 0;

  /**
   * Loads the site, the requested page (or the home page) and the org's courses, then builds the page store.
   */
  async load(requestedPageId: string | null) {
    this.isLoading = true;
    this.loadError = null;
    this.store?.dispose();

    const overview = await siteApi.load();

    if (!overview) {
      this.loadError = siteApi.error;
      this.isLoading = false;

      return;
    }

    const pages = overview.data.pages;
    const target =
      pages.find((summary) => summary.id === requestedPageId) ??
      pages.find((summary) => summary.kind === 'HOME') ??
      pages[0];
    const page = target ? await sitePageApi.getPage(target.id) : undefined;

    if (!page) {
      this.loadError = sitePageApi.error;
      this.isLoading = false;

      return;
    }

    this.page = page;
    this.theme = overview.data.site.theme as TSiteTheme;
    this.savedTheme = this.theme;
    this.chrome = overview.data.site.draftChrome as TSiteChrome;
    this.store = new SiteEditorStore({
      pageId: page.id,
      document: page.draftDocument,
      version: page.draftVersion,
      blockItems: page.blockItems,
      save: (pageId, document, version) => sitePageApi.saveDraft(pageId, document, version),
      saveBlockItems: (pageId, blockId, ids, kind) => sitePageApi.replaceBlockItems(pageId, blockId, ids, kind)
    });
    this.isLoading = false;

    void this.loadCourses();
    void this.loadPosts();
    void this.refreshPreviewData();
  }

  private async loadPosts() {
    this.posts = await sitePostsApi.listPublishedOptions();
  }

  private async loadCourses() {
    await coursesApi.getOrgCourses();

    this.courses = coursesApi.orgCourses.map((course) => ({
      id: course.id,
      slug: course.slug ?? '',
      title: course.title,
      imageUrl: course.logo ?? null,
      isPublished: course.isPublished ?? false
    }));

    if (!this.previewCourseSlug) this.previewCourseSlug = this.previewCourseOptions[0]?.slug ?? null;

    await this.refreshPreviewCourse();
  }

  async selectPreviewCourse(slug: string) {
    this.previewCourseSlug = slug;

    await this.refreshPreviewCourse();
  }

  /**
   * Loads the course the template page is previewed with, for the in-process canvas. The iframe canvas only needs the slug.
   */
  private async refreshPreviewCourse() {
    const slug = this.previewCourseSlug;
    const organization = get(currentOrg);

    if (!this.isCourseTemplate || !slug || !organization.id) {
      this.previewCourse = undefined;

      return;
    }

    const payload = await sitePageApi.loadPreviewCourse(organization.id, slug);

    if (slug !== this.previewCourseSlug) return;

    this.previewCourse = payload?.course
      ? buildSiteCourseTemplateData({
          course: payload.course,
          orgName: payload.organizationName,
          orgAvatarUrl: payload.organizationAvatarUrl,
          enrollHref: '#'
        })
      : undefined;
  }

  async refreshPreviewData() {
    const store = this.store;
    const page = this.page;

    if (!store || !page) return;

    const isTokenStale = Date.now() - this.previewTokenIssuedAt > PREVIEW_TOKEN_REFRESH_MS;

    if (!this.previewToken || isTokenStale || this.previewTokenPageId !== page.id) {
      const result = await siteApi.createPreviewToken(page.id);

      if (!result || this.page?.id !== page.id) return;

      this.previewToken = result.data.token;
      this.previewTokenPageId = page.id;
      this.previewTokenIssuedAt = Date.now();
    }

    const payload: SitePreviewPayload | null = await sitePageApi.loadPreviewPayload(page.id, this.previewToken);

    if (!payload || this.page?.id !== page.id) return;

    this.previewApiData = payload.data;
    this.previewData = toSiteRenderData(store.document, payload.data);
  }

  updateTheme(theme: TSiteTheme) {
    this.theme = theme;
    this.themeStatus = 'saving';

    if (this.themeTimer) clearTimeout(this.themeTimer);

    this.themeTimer = setTimeout(async () => {
      const result = await siteApi.updateTheme(theme);

      if (result) {
        this.savedTheme = theme;
        this.themeStatus = 'saved';

        return;
      }

      this.theme = this.savedTheme;
      this.themeStatus = 'error';
    }, SETTINGS_DEBOUNCE_MS);
  }

  updateChrome(update: (chrome: TSiteChrome) => TSiteChrome) {
    if (!this.chrome) return;

    const next = update(this.chrome);

    this.chrome = next;
    this.chromeStatus = 'saving';

    if (this.chromeTimer) clearTimeout(this.chromeTimer);

    this.chromeTimer = setTimeout(async () => {
      const result = await siteApi.updateChrome(next);

      this.chromeStatus = result ? 'saved' : 'error';
    }, SETTINGS_DEBOUNCE_MS);
  }

  async flushSiteSettings() {
    if (this.themeTimer) {
      clearTimeout(this.themeTimer);
      this.themeTimer = null;

      const result = await siteApi.updateTheme(this.theme);

      this.themeStatus = result ? 'saved' : 'error';
    }

    if (this.chromeTimer && this.chrome) {
      clearTimeout(this.chromeTimer);
      this.chromeTimer = null;

      const result = await siteApi.updateChrome(this.chrome);

      this.chromeStatus = result ? 'saved' : 'error';
    }
  }

  async openPage(pageId: string) {
    await this.store?.flush();
    await this.flushSiteSettings();

    await goto(resolve(`${get(currentOrgPath)}/site/edit?page=${pageId}`, {}));
  }

  /**
   * Reloads the site overview and takes the server's draft chrome, which page create and settings calls can change when
   * they add or remove the page's header link.
   */
  private async reloadSiteChrome() {
    const overview = await siteApi.load();

    if (overview && this.chromeStatus !== 'saving') this.chrome = overview.data.site.draftChrome as TSiteChrome;
  }

  async createPage(body: CreateSitePageBody) {
    await this.flushSiteSettings();

    const result = await sitePageApi.createPage(body);

    if (!result) return null;

    await this.reloadSiteChrome();

    return result.data;
  }

  async updatePageSettings(pageId: string, body: UpdateSitePageSettingsBody) {
    await this.flushSiteSettings();

    const result = await sitePageApi.updateSettings(pageId, body);

    if (!result) return null;

    await this.reloadSiteChrome();

    if (this.page?.id === pageId) {
      this.page = {
        ...this.page,
        ...(result.data as unknown as Partial<SitePageDetail>),
        draftDocument: this.page.draftDocument
      };
    }

    return result.data;
  }

  async deletePage(pageId: string) {
    const result = await sitePageApi.deletePage(pageId);

    if (!result) return false;

    await siteApi.load();

    if (this.page?.id === pageId) {
      const home = this.pages.find((summary) => summary.kind === 'HOME');

      await goto(resolve(`${get(currentOrgPath)}/site/edit${home ? `?page=${home.id}` : ''}`, {}));
    }

    return true;
  }

  /**
   * Saves every pending edit so the assistant reads and changes the latest working copy.
   */
  async prepareForAssistant() {
    await this.store?.flush();
    await this.flushSiteSettings();
  }

  /**
   * Takes the server's working copy of the theme, chrome, page list and open page after the assistant changed them.
   */
  async syncFromServer() {
    const overview = await siteApi.load();

    if (overview) {
      this.theme = overview.data.site.theme as TSiteTheme;
      this.savedTheme = this.theme;
      this.chrome = overview.data.site.draftChrome as TSiteChrome;
    }

    await this.reloadAfterConflict();
  }

  async reloadAfterConflict() {
    const page = this.page ? await sitePageApi.getPage(this.page.id) : undefined;

    if (!page || !this.store) return;

    this.page = page;
    this.store.replaceFromServer(page.draftDocument, page.draftVersion, page.blockItems);
    void this.refreshPreviewData();
  }

  dispose() {
    if (this.themeTimer) clearTimeout(this.themeTimer);

    if (this.chromeTimer) clearTimeout(this.chromeTimer);

    this.store?.dispose();
  }
}
