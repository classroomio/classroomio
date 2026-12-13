import { BaseApi, classroomio } from '$lib/utils/services/api';
import type { GetOrgCoursesRequest } from '$features/course/types';
import type { ListLearningPathsRequest } from '$features/learning-path/utils/types';
import { ORG_COURSES_PAGE_SIZE } from '$features/course/utils/course-list-filters';
import { parsePathListFilters, toPathListApiQuery } from '$features/learning-path/utils/path-list-filters';
import type { SidebarSwitcherEntry } from '../utils/types';

export class SidebarSwitcherApi extends BaseApi {
  searchTerm = $state('');
  searchEntries = $state<SidebarSwitcherEntry[] | null>(null);
  isLoadingList = $state(false);
  failed = $state(false);

  #requestSeq = 0;

  /**
   * Fills a shared list store through its own loader, only when the store has
   * nothing reusable. `load` resolves to whether the request succeeded.
   */
  async ensureList(isReusable: () => boolean, load: () => Promise<boolean>) {
    if (isReusable() || this.isLoadingList) return;

    this.isLoadingList = true;
    this.failed = false;

    try {
      const succeeded = await load();
      this.failed = !succeeded;
    } finally {
      this.isLoadingList = false;
    }
  }

  clearSearch() {
    this.#requestSeq += 1;
    this.searchTerm = '';
    this.searchEntries = null;
    this.failed = false;
  }

  async searchOrgCourses(search: string) {
    const trimmedSearch = search.trim();
    if (!trimmedSearch) {
      this.clearSearch();
      return;
    }

    const requestSeq = this.#startSearch(trimmedSearch);

    await this.execute<GetOrgCoursesRequest>({
      requestFn: () =>
        classroomio.organization.courses.$get({
          query: { page: '1', limit: String(ORG_COURSES_PAGE_SIZE), search: trimmedSearch }
        }),
      logContext: 'searching courses for the sidebar switcher',
      onSuccess: (response) => {
        if (requestSeq !== this.#requestSeq) return;

        this.searchEntries = (response.data ?? []).map((course) => ({
          id: course.id,
          title: course.title,
          courseType: course.type
        }));
      },
      onError: () => this.#markSearchFailed(requestSeq)
    });
  }

  async searchLearningPaths(organizationId: string, search: string) {
    const trimmedSearch = search.trim();
    if (!organizationId || !trimmedSearch) {
      this.clearSearch();
      return;
    }

    const requestSeq = this.#startSearch(trimmedSearch);
    const defaultFilters = parsePathListFilters(new URLSearchParams());
    const query = toPathListApiQuery(organizationId, { ...defaultFilters, search: trimmedSearch }, 1);

    await this.execute<ListLearningPathsRequest>({
      requestFn: () => classroomio['learning-path'].$get({ query }),
      logContext: 'searching learning paths for the sidebar switcher',
      onSuccess: (response) => {
        if (requestSeq !== this.#requestSeq) return;

        const paths = Array.isArray(response.data) ? response.data : [];
        this.searchEntries = paths.map((path) => ({ id: path.publicId ?? path.id, title: path.name }));
      },
      onError: () => this.#markSearchFailed(requestSeq)
    });
  }

  #startSearch(search: string): number {
    this.searchTerm = search;
    this.searchEntries = null;
    this.failed = false;

    return ++this.#requestSeq;
  }

  #markSearchFailed(requestSeq: number) {
    if (requestSeq !== this.#requestSeq) return;

    this.failed = true;
  }
}
