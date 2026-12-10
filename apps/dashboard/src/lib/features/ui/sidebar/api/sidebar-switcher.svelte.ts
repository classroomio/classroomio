import { BaseApi, classroomio } from '$lib/utils/services/api';
import type { GetOrgCoursesRequest, GetUserEnrolledCoursesRequest } from '$features/course/types';
import type { ListLearningPathsRequest } from '$features/learning-path/utils/types';
import type { ListSwitcherCohortsRequest, SidebarSwitcherEntry } from '../utils/types';

const SWITCHER_PAGE_SIZE = '20';

export class SidebarSwitcherApi extends BaseApi {
  entries = $state<SidebarSwitcherEntry[] | null>(null);
  failed = $state(false);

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

        this.failed = false;
        this.entries = (response.data ?? []).map((course) => ({
          id: course.id,
          title: course.title,
          courseType: course.type
        }));
      },
      onError: () => this.#markFailed(requestSeq)
    });
  }

  async listEnrolledCourses() {
    if (!this.#claimLoad('enrolled-courses')) return;

    const requestSeq = ++this.#requestSeq;

    await this.execute<GetUserEnrolledCoursesRequest>({
      requestFn: () => classroomio.organization.courses.enrolled.$get({ query: { nonPathOnly: true } }),
      logContext: 'listing enrolled courses for the sidebar switcher',
      onSuccess: (response) => {
        if (requestSeq !== this.#requestSeq) return;

        this.failed = false;
        this.entries = (response.data ?? []).map((course) => ({ id: course.id, title: course.title }));
      },
      onError: () => {
        this.#loadedKey = '';
        this.#markFailed(requestSeq);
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
        this.failed = false;
        this.entries = paths.map((path) => ({ id: path.publicId ?? path.id, title: path.name }));
      },
      onError: () => this.#markFailed(requestSeq)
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

        this.failed = false;
        this.entries = (response.data ?? []).map((cohort) => ({ id: cohort.id, title: cohort.name }));
      },
      onError: () => {
        this.#loadedKey = '';
        this.#markFailed(requestSeq);
      }
    });
  }

  #markFailed(requestSeq: number) {
    if (requestSeq !== this.#requestSeq) return;

    this.entries = null;
    this.failed = true;
  }

  #claimLoad(key: string): boolean {
    if (this.#loadedKey === key) return false;

    this.#loadedKey = key;

    return true;
  }
}
