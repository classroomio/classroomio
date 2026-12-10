import { BaseApi, classroomio } from '$lib/utils/services/api';
import type { GetOrgCoursesRequest, GetUserEnrolledCoursesRequest } from '$features/course/types';
import type { ListLearningPathsRequest } from '$features/learning-path/utils/types';
import type { ListSwitcherCohortsRequest, SidebarSwitcherEntry } from '../utils/types';

const SWITCHER_PAGE_SIZE = '20';

/**
 * Loads the items the sidebar identity card can switch to. Each sidebar owns an
 * instance, so searching here never touches the state of the list pages.
 */
export class SidebarSwitcherApi extends BaseApi {
  entries = $state<SidebarSwitcherEntry[] | null>(null);

  #requestSeq = 0;
  #loadedKey = '';

  async searchOrgCourses(search: string) {
    const requestSeq = ++this.#requestSeq;
    const trimmedSearch = search.trim();

    await this.execute<GetOrgCoursesRequest>({
      requestFn: () =>
        classroomio.organization.courses.$get({
          query: { page: '1', limit: SWITCHER_PAGE_SIZE, search: trimmedSearch || undefined }
        }),
      logContext: 'searching courses for the sidebar switcher',
      onSuccess: (response) => {
        if (requestSeq !== this.#requestSeq) return;

        this.entries = (response.data ?? []).map((course) => ({ id: course.id, title: course.title }));
      }
    });
  }

  async listEnrolledCourses() {
    if (!this.#claimLoad('enrolled-courses')) return;

    const requestSeq = ++this.#requestSeq;

    await this.execute<GetUserEnrolledCoursesRequest>({
      requestFn: () => classroomio.organization.courses.enrolled.$get({ query: {} }),
      logContext: 'listing enrolled courses for the sidebar switcher',
      onSuccess: (response) => {
        if (requestSeq !== this.#requestSeq) return;

        this.entries = (response.data ?? []).map((course) => ({ id: course.id, title: course.title }));
      },
      onError: () => {
        this.#loadedKey = '';
      }
    });
  }

  async searchLearningPaths(organizationId: string, search: string) {
    if (!organizationId) return;

    const requestSeq = ++this.#requestSeq;
    const trimmedSearch = search.trim();

    await this.execute<ListLearningPathsRequest>({
      requestFn: () =>
        classroomio['learning-path'].$get({
          query: {
            organizationId,
            page: '1',
            limit: SWITCHER_PAGE_SIZE,
            ...(trimmedSearch ? { search: trimmedSearch } : {})
          }
        }),
      logContext: 'searching learning paths for the sidebar switcher',
      onSuccess: (response) => {
        if (requestSeq !== this.#requestSeq) return;

        const paths = Array.isArray(response.data) ? response.data : [];
        this.entries = paths.map((path) => ({ id: path.publicId ?? path.id, title: path.name }));
      }
    });
  }

  async listCohorts(organizationId: string) {
    if (!organizationId || !this.#claimLoad(`cohorts:${organizationId}`)) return;

    const requestSeq = ++this.#requestSeq;

    await this.execute<ListSwitcherCohortsRequest>({
      requestFn: () => classroomio.cohort.$get({ query: { organizationId } }),
      logContext: 'listing cohorts for the sidebar switcher',
      onSuccess: (response) => {
        if (requestSeq !== this.#requestSeq) return;

        this.entries = (response.data ?? []).map((cohort) => ({ id: cohort.id, title: cohort.name }));
      },
      onError: () => {
        this.#loadedKey = '';
      }
    });
  }

  #claimLoad(key: string): boolean {
    if (this.#loadedKey === key) return false;

    this.#loadedKey = key;

    return true;
  }
}
