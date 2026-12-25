import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import type {
  GetOrgCoursesRequest,
  GetOrgCoursesRequestQuery,
  GetRecommendedCoursesRequest,
  GetRecommendedCoursesRequestQuery,
  GetUserEnrolledCoursesRequest,
  OrgCourses,
  OrgCoursesPagination,
  OrgCoursesQuery,
  RecommendedCourses,
  RecommendedCoursesPagination,
  RecommendedCoursesQuery,
  UserEnrolledCourses
} from '$features/course/types';

import { SvelteSet } from 'svelte/reactivity';
import { get } from 'svelte/store';
import { currentOrg } from '$lib/utils/store/org';
import type { ListScope } from '$lib/utils/functions/list-scope';

export const ENROLLED_STANDALONE_SCOPE_QUERY = 'nonPathOnly';

/**
 * API class for course operations
 */
export class CoursesApi extends BaseApiWithErrors {
  orgCourses = $state<OrgCourses>([]);
  orgCoursesPagination = $state<OrgCoursesPagination | null>(null);
  orgCoursesScope = $state<ListScope | null>(null);
  enrolledCourses = $state<UserEnrolledCourses>([]);
  enrolledCoursesScope = $state<ListScope | null>(null);
  recommendedCourses = $state<RecommendedCourses>([]);
  private recommendedRequestId = 0;
  recommendedCoursesPagination = $state<RecommendedCoursesPagination | null>(null);
  private activeOrgCoursesRequestController: AbortController | null = null;

  cancelOrgCoursesRequest() {
    this.activeOrgCoursesRequestController?.abort();
    this.activeOrgCoursesRequestController = null;
  }

  /** Seeds the org course list from a page `load`, recording which org and filters it holds. */
  setOrgCourses(courses: OrgCourses, scope: ListScope) {
    this.orgCourses = courses;
    this.orgCoursesScope = scope;
  }

  /** Keeps list UIs in sync after a course is deleted (server data is updated separately on navigation). */
  removeCourseFromLists(courseId: string) {
    this.orgCourses = this.orgCourses.filter((c) => c.id !== courseId);
    this.enrolledCourses = this.enrolledCourses.filter((c) => c.id !== courseId);
    this.recommendedCourses = this.recommendedCourses.filter((c) => c.id !== courseId);
  }

  /**
   * Fetches org courses for the current organization
   * Org ID is automatically added from currentOrg store
   */
  async getOrgCourses(options: { tagSlugs?: string[] } = {}) {
    const { tagSlugs = [] } = options;
    const allCourses: OrgCourses = [];
    let page = 1;
    let totalPages = 1;
    let lastResponse: Awaited<ReturnType<CoursesApi['getOrgCoursesPage']>> | undefined;

    while (page <= totalPages) {
      const response = await this.getOrgCoursesPage({ page, limit: 100 }, tagSlugs);
      if (!response) {
        return response;
      }

      allCourses.push(...(response.data ?? []));
      totalPages = response.pagination?.totalPages ?? 1;
      lastResponse = response;
      page += 1;
    }

    this.orgCourses = allCourses;
    this.orgCoursesPagination = lastResponse?.pagination ?? null;

    return lastResponse;
  }

  async getOrgCoursesPage(
    query: Partial<OrgCoursesQuery> = {},
    tagSlugs: string[] = [],
    options: { abortPrevious?: boolean; signal?: AbortSignal } = {}
  ) {
    const normalizedTagSlugs = Array.from(new SvelteSet(tagSlugs.map((tag) => tag.trim()).filter(Boolean)));
    const scope = toOrgCoursesScope(query, normalizedTagSlugs);
    const requestQuery: GetOrgCoursesRequestQuery = {
      page: String(query.page ?? 1),
      limit: String(query.limit ?? 20),
      search: query.search,
      tags: normalizedTagSlugs.length > 0 ? normalizedTagSlugs.join(',') : undefined,
      type: query.type,
      status: query.status,
      pricing: query.pricing,
      sort: query.sort,
      order: query.order
    };

    let requestSignal = options.signal;
    let requestController: AbortController | null = null;

    if (options.abortPrevious) {
      this.cancelOrgCoursesRequest();
      requestController = new AbortController();
      this.activeOrgCoursesRequestController = requestController;
      requestSignal = requestController.signal;
    }

    const response = await this.execute<GetOrgCoursesRequest>({
      requestFn: () =>
        classroomio.organization.courses.$get(
          {
            query: requestQuery
          },
          {
            init: {
              signal: requestSignal
            }
          }
        ),
      logContext: 'fetching org courses',
      onSuccess: (response) => {
        if (response.data) {
          this.orgCourses = response.data;
          this.orgCoursesScope = scope;
        }

        this.orgCoursesPagination = response.pagination;
      }
    });

    if (requestController && this.activeOrgCoursesRequestController === requestController) {
      this.activeOrgCoursesRequestController = null;
    }

    return response;
  }

  /**
   * Fetches user enrolled courses for the current organization
   * Org ID is automatically added from currentOrg store
   */
  async getEnrolledCourses(options: { nonPathOnly?: boolean } = {}) {
    const orgId = get(currentOrg).id;
    const query = options.nonPathOnly ? ENROLLED_STANDALONE_SCOPE_QUERY : '';

    return this.execute<GetUserEnrolledCoursesRequest>({
      requestFn: () => classroomio.organization.courses.enrolled.$get({ query: options }),
      logContext: 'fetching enrolled courses',
      onSuccess: (response) => {
        if (response.data) {
          this.enrolledCourses = response.data;
          this.enrolledCoursesScope = { orgId, query };
        }
      }
    });
  }

  /**
   * Fetches recommended courses (published courses user isn't enrolled in) for the current organization
   * Org ID is automatically added from currentOrg store
   */
  async getRecommendedCourses(options: RecommendedCoursesQuery = {}) {
    const query: GetRecommendedCoursesRequestQuery = {
      limit: options.limit ? String(options.limit) : undefined,
      page: options.page ? String(options.page) : undefined,
      sort: options.sort,
      order: options.order
    };

    const requestId = ++this.recommendedRequestId;

    await this.execute<GetRecommendedCoursesRequest>({
      requestFn: () =>
        classroomio.organization.courses.recommended.$get({
          query
        }),
      logContext: 'fetching recommended courses',
      onSuccess: (response) => {
        if (requestId !== this.recommendedRequestId) return;

        if (response.data) {
          this.recommendedCourses = response.data;
        }
        if ('pagination' in response && response.pagination) {
          this.recommendedCoursesPagination = response.pagination;
        }
        this.errors = {};
      },
      onError: (result) => {
        console.error('Failed to fetch recommended courses:', result.message);
      }
    });
  }
}

function toOrgCoursesScope(query: Partial<OrgCoursesQuery>, tagSlugs: string[]): ListScope {
  const params = new URLSearchParams();
  const narrowingEntries: [string, string | undefined][] = [
    ['search', query.search],
    ['tags', tagSlugs.join(',')],
    ['type', query.type],
    ['status', query.status],
    ['pricing', query.pricing]
  ];

  for (const [key, value] of narrowingEntries) {
    if (value) params.set(key, value);
  }

  return { orgId: get(currentOrg).id, query: params.toString() };
}

export const coursesApi = /* @__PURE__ */ new CoursesApi();
