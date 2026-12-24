import { ApiError, BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { ErrorCodes } from '@cio/utils/constants';
import type {
  CreateLearningPathData,
  CreateLearningPathInput,
  CreateLearningPathRequest,
  DeleteLearningPathRequest,
  GetLearningPathDetailRequest,
  LearningPathDetail,
  LearningPathSummary,
  EnrollInLearningPathRequest,
  ExplorePathItem,
  GetPublicLearningPathRequest,
  ListPublicLearningPathsRequest,
  ListRecommendedLearningPathsRequest,
  LearningPathsPagination,
  ListLearningPathsRequest,
  PathDetailRequest,
  PathListFilters,
  PublicLearningPathDetail,
  UpdateLearningPathData,
  UpdateLearningPathRequest,
  PublicLearningPathItem,
  RecommendedLearningPath,
  MarkPathCourseOpenedRequest,
  SetPathTagsRequest,
  UpdatePathSettingsRequest
} from '../utils/types';
import { getStudentCourseContinuePath } from '$features/course/utils/student-course-navigation';
import type { GetPathJourneyRequest, PathJourney } from '$features/lms/utils/types';
import type { EarnedPathCertificate, GetEarnedCertificatesRequest } from '$features/lms/utils/types';
import type { CourseInPathContext, CourseInPathNode } from '../components/types';
import {
  ZCreateLearningPath,
  ZUpdateLearningPath,
  type TUpdateLearningPath
} from '@cio/utils/validation/learning-path';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { orgNavCountsApi } from '$features/ui/sidebar/org-sidebar/org-nav-counts.svelte';
import { currentOrg } from '$lib/utils/store/org';
import { get } from 'svelte/store';
import { snackbar } from '$features/ui/snackbar/store';
import { t } from '$lib/utils/functions/translations';
import { slugifyForFilename } from '@cio/utils/functions';
import { pathListScopeQuery, toPathListApiQuery } from '../utils/path-list-filters';
import type { ListScope } from '$lib/utils/functions/list-scope';
import { currentlyLearningFeed, myLearningFeed } from '$features/lms/api/enrolled.svelte';

/** Staff workspace API: every request hits team-only endpoints (org admin or assigned tutor). Learner data lives in pathJourneyApi. */
export class LearningPathApi extends BaseApiWithErrors {
  paths = $state<LearningPathSummary[]>([]);
  pathsPagination = $state<LearningPathsPagination | null>(null);
  pathsScope = $state<ListScope | null>(null);
  currentPath = $state<LearningPathDetail | null>(null);

  private loadedPathId = $state<string | null>(null);
  private isPathDirty = $state(false);
  private inFlightPathRequests = new Map<string, PathDetailRequest>();
  private pathRequestSeq = 0;
  private courseChangeSeq = 0;
  private latestRequestedPathId: string | null = null;
  private listedOrgId: string | null = null;
  private listPathsRequestSeq = 0;
  isNotFound = $state(false);
  isForbidden = $state(false);
  loadError = $state<string | null>(null);
  isLoadingMorePaths = $state(false);

  /**
   * True while another server page exists (`page < totalPages`).
   */
  get hasMorePaths(): boolean {
    const pagination = this.pathsPagination;
    if (!pagination) return false;

    return pagination.page < pagination.totalPages;
  }

  /**
   * Ensures the staff detail for a path is loaded. Resolves to three outcomes
   * the route renders directly: `isNotFound` for a 404, `isForbidden` for a
   * 403 (not-permitted dialog), and `loadError` for any other failure.
   */
  async ensurePath(pathId: string): Promise<LearningPathDetail | null> {
    if (!pathId) return null;

    this.latestRequestedPathId = pathId;

    if (
      !this.isPathDirty &&
      (this.loadedPathId === pathId || this.currentPath?.publicId === pathId || this.currentPath?.id === pathId) &&
      this.currentPath
    ) {
      return this.currentPath;
    }

    const navSeq = ++this.pathRequestSeq;
    this.isNotFound = false;
    this.isForbidden = false;
    this.loadError = null;

    let pathRequest = !this.isPathDirty ? this.inFlightPathRequests.get(pathId) : undefined;
    if (!pathRequest) {
      pathRequest = { promise: this.get(pathId), courseChangeSeq: this.courseChangeSeq };
      this.inFlightPathRequests.set(pathId, pathRequest);
    }

    try {
      const detail = await pathRequest.promise;

      // Only the latest navigation may write shared state; earlier
      // requests resolve for their caller but leave currentPath alone.
      if (this.pathRequestSeq !== navSeq) {
        return detail;
      }

      if (detail && this.courseChangeSeq !== pathRequest.courseChangeSeq) {
        this.isPathDirty = true;
        return this.ensurePath(pathId);
      }

      if (detail) {
        this.currentPath = detail;
        this.loadedPathId = pathId;
        this.isPathDirty = false;
        this.isNotFound = false;
        this.isForbidden = false;
        this.loadError = null;
      } else {
        this.currentPath = null;
        this.isNotFound = true;
        this.isForbidden = false;
        this.loadError = null;
      }

      return detail;
    } catch (error) {
      if (this.pathRequestSeq !== navSeq) {
        return null;
      }

      this.currentPath = null;
      const status = error instanceof ApiError ? error.status : undefined;
      this.isNotFound = status === 404;
      this.isForbidden = status === 403;
      this.loadError =
        this.isNotFound || this.isForbidden
          ? null
          : error instanceof Error
            ? error.message
            : 'Failed to load learning path';

      return null;
    } finally {
      if (this.inFlightPathRequests.get(pathId) === pathRequest) {
        this.inFlightPathRequests.delete(pathId);
      }
    }
  }

  invalidatePath(pathId?: string) {
    if (
      !pathId ||
      this.loadedPathId === pathId ||
      this.currentPath?.id === pathId ||
      this.currentPath?.publicId === pathId
    ) {
      this.isPathDirty = true;
    }
  }

  /** Records a course change made from a path page, so a path detail requested before it is fetched again. */
  markCourseChanged() {
    this.courseChangeSeq += 1;
  }

  async refreshPath(pathId: string) {
    this.invalidatePath(pathId);
    return this.ensurePath(pathId);
  }

  /**
   * Seeds the listing store from server `load` data. Replaces the list, so each
   * navigation or invalidation starts from the server's page 1.
   */
  setPathList(paths: LearningPathSummary[], pagination: LearningPathsPagination | null, scope: ListScope) {
    this.listPathsRequestSeq += 1;
    this.paths = Array.isArray(paths) ? [...paths] : [];
    this.pathsPagination = pagination;
    this.pathsScope = scope;
  }

  /**
   * Lists one server page of learning paths for the URL-driven listing.
   * Page 1 replaces the list; later pages append, skipping ids already present.
   */
  async listPaths(organizationId?: string, filters?: PathListFilters, page = 1): Promise<void> {
    const orgId = organizationId || get(currentOrg).id;
    if (!orgId || !filters) return;

    this.listedOrgId = orgId;
    const seq = ++this.listPathsRequestSeq;
    const query = toPathListApiQuery(orgId, filters, page);

    await this.execute<ListLearningPathsRequest>({
      requestFn: () =>
        classroomio['learning-path'].$get({
          query
        }),
      logContext: 'listing learning paths',
      onSuccess: (result) => {
        if (this.listedOrgId !== orgId || seq !== this.listPathsRequestSeq) return;

        const incoming = Array.isArray(result.data) ? result.data : [];
        if (page <= 1) {
          this.paths = incoming;
        } else {
          const seen = new Set(this.paths.map((p) => p.id));
          this.paths = [...this.paths, ...incoming.filter((p) => !seen.has(p.id))];
        }
        this.pathsPagination = result.pagination ?? null;
        this.pathsScope = { orgId, query: pathListScopeQuery(filters) };
      }
    });
  }

  /**
   * Appends the next server page to the listing, for the "Load more" button.
   */
  async loadMorePaths(organizationId?: string, filters?: PathListFilters): Promise<void> {
    const orgId = organizationId || get(currentOrg).id;
    if (!orgId || !filters || this.isLoadingMorePaths) return;

    const nextPage = (this.pathsPagination?.page ?? 0) + 1;
    this.isLoadingMorePaths = true;

    try {
      await this.listPaths(orgId, filters, nextPage);
    } finally {
      this.isLoadingMorePaths = false;
    }
  }

  async get(pathId: string): Promise<LearningPathDetail | null> {
    let requestError: Error | null = null;
    let fetchedDetail: LearningPathDetail | null = null;

    await this.execute<GetLearningPathDetailRequest>({
      requestFn: () => classroomio['learning-path'][':pathId'].$get({ param: { pathId } }),
      logContext: 'getting learning path detail',
      onSuccess: (result) => {
        fetchedDetail = result.data;
        this.paths = this.paths.map((p) =>
          p.id === result.data.id || p.publicId === result.data.publicId ? { ...p, ...result.data } : p
        );
      },
      onError: (err) => {
        const message =
          typeof err === 'string'
            ? err
            : err && typeof err === 'object' && 'error' in err
              ? String((err as { error: unknown }).error)
              : 'Failed to load learning path';
        const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : null;
        // Preserve the access signals: execute swallows HTTP status, so map
        // the shared error codes back here. ensurePath relies on them to
        // render not-found vs not-permitted instead of a generic load error.
        if (code === ErrorCodes.LEARNING_PATH_NOT_FOUND) {
          requestError = new ApiError(message, 404);
        } else if (code === ErrorCodes.UNAUTHORIZED || code === ErrorCodes.FORBIDDEN) {
          requestError = new ApiError(message, 403);
        } else {
          requestError = new Error(message);
        }
      }
    });

    if (requestError) {
      throw requestError;
    }

    return fetchedDetail;
  }

  async create(data: CreateLearningPathInput): Promise<CreateLearningPathData | undefined> {
    const orgId = data.organizationId || get(currentOrg).id;
    if (!orgId) {
      throw new Error('No organization selected');
    }

    const validationResult = ZCreateLearningPath.safeParse({
      name: data.name,
      description: data.description,
      organizationId: orgId
    });

    if (!validationResult.success) {
      this.errors = mapZodErrorsToTranslations(validationResult.error);
      return undefined;
    }

    const res = await this.execute<CreateLearningPathRequest>({
      requestFn: () =>
        classroomio['learning-path'].$post({
          json: {
            name: data.name,
            description: data.description,
            organizationId: orgId
          }
        }),
      logContext: 'creating learning path',
      onSuccess: () => {
        orgNavCountsApi.adjustCount('learningPaths', 1);
        snackbar.success('learningPath.snackbar.created');
      }
    });

    return res?.data;
  }

  removePathFromLists(pathId: string) {
    this.paths = this.paths.filter((p) => p.id !== pathId && p.publicId !== pathId);

    if (this.pathsPagination) {
      this.pathsPagination = {
        ...this.pathsPagination,
        total: Math.max(0, this.pathsPagination.total - 1)
      };
    }
  }

  async update(
    pathId: string,
    data: TUpdateLearningPath,
    options: { showSuccessToast?: boolean } = {}
  ): Promise<UpdateLearningPathData | null> {
    const { showSuccessToast = true } = options;

    this.errors = {};

    const validationResult = ZUpdateLearningPath.safeParse(data);
    if (!validationResult.success) {
      this.errors = mapZodErrorsToTranslations(validationResult.error);
      const firstError = this.errors.general ?? Object.values(this.errors).find(Boolean);
      if (firstError) {
        snackbar.error(firstError);
      }
      return null;
    }

    const res = await this.execute<UpdateLearningPathRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId'].$put({
          param: { pathId },
          json: validationResult.data
        }),
      logContext: 'updating learning path',
      onSuccess: async (result) => {
        const isCurrentPath =
          this.currentPath && (this.currentPath.id === pathId || this.currentPath.publicId === pathId);
        const mayHavePublishedCourses = data.isPublished === true && Boolean(result.data.isPublished);
        const openPathOwnsNavigation =
          this.latestRequestedPathId === this.currentPath?.id ||
          this.latestRequestedPathId === this.currentPath?.publicId;
        const openPathId = openPathOwnsNavigation ? this.latestRequestedPathId : null;

        if (this.currentPath && isCurrentPath) {
          this.currentPath = { ...this.currentPath, ...result.data };
        }

        if (mayHavePublishedCourses) {
          this.markCourseChanged();
        }

        if (mayHavePublishedCourses && openPathId) {
          await this.refreshPath(openPathId);
        }
        this.paths = this.paths.map((p) => (p.id === pathId || p.publicId === pathId ? { ...p, ...result.data } : p));
        if (showSuccessToast) {
          snackbar.success('learningPath.snackbar.updated');
        }
      },
      onError: (err) => {
        const code = err && typeof err === 'object' && 'code' in err ? err.code : undefined;

        if (code === ErrorCodes.LEARNING_PATH_SLUG_TAKEN) {
          this.errors = { slug: 'learningPath.settings.general.slug_taken' };
        }
      }
    });

    return res?.data ?? null;
  }

  async setTags(pathId: string, tagIds: string[]): Promise<boolean> {
    const res = await this.execute<SetPathTagsRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['tags'].$put({
          param: { pathId },
          json: { tagIds }
        }),
      logContext: 'setting learning path tags',
      onSuccess: (result) => {
        if (this.currentPath && (this.currentPath.id === pathId || this.currentPath.publicId === pathId)) {
          const savedTagIds = result.data.map((tag) => tag.id);

          this.currentPath = { ...this.currentPath, tagIds: savedTagIds };
        }
      }
    });

    return Boolean(res?.success);
  }

  /**
   * Saves the path certificate choice. The server merges it into the stored certificate settings,
   * so unsaved certificate design edits in `currentPath` are neither sent nor overwritten.
   */
  async setReplacesCourseCertificates(pathId: string, replacesCourseCertificates: boolean): Promise<boolean> {
    const res = await this.execute<UpdatePathSettingsRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['settings'].$patch({
          param: { pathId },
          json: { replacesCourseCertificates }
        }),
      logContext: 'updating learning path certificate choice',
      onSuccess: () => {
        const path = this.currentPath;
        if (!path || (path.id !== pathId && path.publicId !== pathId)) return;

        path.certificate = { ...(path.certificate ?? {}), replacesCourseCertificates };
      }
    });

    return Boolean(res?.success);
  }

  async delete(pathId: string): Promise<void> {
    await this.execute<DeleteLearningPathRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId'].$delete({
          param: { pathId }
        }),
      logContext: 'deleting learning path',
      onSuccess: () => {
        this.removePathFromLists(pathId);
        if (this.currentPath?.id === pathId || this.currentPath?.publicId === pathId) {
          this.currentPath = null;
        }
        this.invalidatePath(pathId);
        orgNavCountsApi.adjustCount('learningPaths', -1);
        snackbar.success('learningPath.snackbar.deleted');
      }
    });
  }
}

export const learningPathApi = /* @__PURE__ */ new LearningPathApi();

function isNotPathMemberError(result: unknown): boolean {
  if (typeof result !== 'object' || result === null) return false;

  const body = result as { code?: unknown; error?: unknown };
  return (
    body.code === 'UNAUTHORIZED' &&
    typeof body.error === 'string' &&
    body.error.includes('member of this learning path')
  );
}

const RETRYABLE_JOURNEY_STATUSES = new Set([0, 408, 429]);

/** Whether a failed journey request may succeed on retry: no response, a timeout, rate limiting, or a server error. */
function isRetryableJourneyFailure(status: number | undefined): boolean {
  return status === undefined || RETRYABLE_JOURNEY_STATUSES.has(status) || status >= 500;
}

class LearnerPathStore extends BaseApiWithErrors {
  private journeyRequestSeq = 0;
  private publicDetailRequestSeq = 0;
  private pathContextRequestSeq = 0;
  private recommendedRequestSeq = 0;
  private exploreRequestSeq = 0;

  // Selected path journey for the detail page
  selectedJourney = $state<PathJourney | null>(null);
  // True once the in-flight selected-journey request finished (found or not).
  // Guards redirects that must only fire for definitively-unenrolled paths.
  selectedJourneyLoaded = $state(false);

  selectedJourneyForbidden = $state(false);
  /** True when the last selected-journey request failed on a server or network error. */
  selectedJourneyLoadFailed = $state(false);

  explorePaths = $state<ExplorePathItem[]>([]);
  /** The organization `explorePaths` belongs to. */
  private explorePathsOrgId: string | null = null;

  /** Explore's paths; null until the first result for the current organization arrives. */
  recommendedPaths = $state<RecommendedLearningPath[] | null>(null);
  publishedPathCount = $state(0);
  isLoadingRecommended = $state(false);
  recommendedLoadFailed = $state(false);
  /** The organization `recommendedPaths` belongs to. */
  private recommendedOrgId: string | null = null;

  catalogPaths = $state<PublicLearningPathItem[]>([]);

  // Completed paths in the certificates feed, including ones without a downloadable certificate
  pathCertificates = $state<EarnedPathCertificate[]>([]);

  // Public detail (with courses) for the explore preview modal
  publicPathDetail = $state<PublicLearningPathDetail | null>(null);
  isLoadingPublicPathDetail = $state(false);

  // True while a certificate file is being generated for download
  isDownloadingCertificate = $state(false);

  // Journey cache keyed by path id and publicId
  private journeyCache = new Map<string, PathJourney>();
  /** The organization whose journeys `journeyCache` holds. */
  private journeyCacheOrgId: string | null = null;

  pathContext = $state<CourseInPathContext | null>(null);
  pathContextSettled = $state(false);

  /** Drops cached journeys so lock/progress reads refetch after completions. */
  invalidateJourneyCache(): void {
    this.journeyCache.clear();
  }

  hasPathCertificate(pathId: string): boolean {
    return this.pathCertificates.some((certificate) => certificate.id === pathId && certificate.certificateAvailable);
  }

  async listCertificates(): Promise<void> {
    // The unified certificates feed mixes courses and paths: follow every
    // page and keep the paths, so the check works with many certificates.
    const collected: EarnedPathCertificate[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const response = await this.execute<GetEarnedCertificatesRequest>({
        requestFn: () => classroomio.organization.certificates.$get({ query: { page: String(page), limit: '50' } }),
        logContext: 'loading path certificates'
      });
      const items = response?.data ?? [];
      collected.push(...items.flatMap((item) => (item.kind === 'learning_path' ? [item.data] : [])));
      totalPages = response?.pagination?.totalPages ?? 1;
      page += 1;
    } while (page <= totalPages);
    this.pathCertificates = collected;
  }

  async ensureSelectedPath(pathId: string): Promise<PathJourney | null> {
    if (!pathId) return null;

    const requestSeq = ++this.journeyRequestSeq;
    this.selectedJourneyLoaded = false;
    this.selectedJourneyForbidden = false;
    this.selectedJourneyLoadFailed = false;
    try {
      const journey = await this.fetchJourney(pathId, { requestSeq, fresh: true });
      if (requestSeq !== this.journeyRequestSeq) return null;

      const fallbackJourney = this.selectedJourneyLoadFailed ? (this.journeyCache.get(pathId) ?? null) : null;
      this.selectedJourney = journey ?? fallbackJourney;

      return this.selectedJourney;
    } finally {
      this.selectedJourneyLoaded = true;
    }
  }

  /** Empties the journey cache when the current organization is not the one that filled it; returns the current organization id. */
  private syncJourneyCacheOrg(): string {
    const orgId = get(currentOrg).id;
    if (orgId !== this.journeyCacheOrgId) {
      this.journeyCache.clear();
      this.journeyCacheOrgId = orgId;
    }

    return orgId;
  }

  /**
   * Reads a path's journey, from the cache unless `fresh` is set, and caches the result for the
   * organization that was current when the request started.
   */
  private async fetchJourney(
    pathId: string,
    options: { requestSeq?: number; fresh?: boolean } = {}
  ): Promise<PathJourney | null> {
    const { requestSeq, fresh = false } = options;
    const orgId = this.syncJourneyCacheOrg();
    const cached = fresh ? undefined : this.journeyCache.get(pathId);
    if (cached) return cached;

    const response = await this.execute<GetPathJourneyRequest>({
      requestFn: () => classroomio['learning-path'][':pathId'].journey.$get({ param: { pathId } }),
      logContext: 'loading learning path journey',
      onError: (result) => {
        if (requestSeq !== undefined && requestSeq !== this.journeyRequestSeq) return;

        if (isNotPathMemberError(result)) {
          this.selectedJourneyForbidden = true;
        } else if (isRetryableJourneyFailure(result.status)) {
          this.selectedJourneyLoadFailed = true;
        }
      }
    });
    const journey = response?.data ?? null;
    if (!journey) return null;
    if (this.syncJourneyCacheOrg() !== orgId) return journey;

    this.journeyCache.set(journey.path.id, journey);
    if (journey.path.publicId) this.journeyCache.set(journey.path.publicId, journey);

    return journey;
  }

  /**
   * Builds the path ribbon for a course. The URL is the source of truth: only a
   * path visit passes `publicId`, and without one the course has no ribbon, even
   * when it also belongs to a path the learner joined.
   */
  async loadPathContext(courseId: string, publicId?: string): Promise<void> {
    const requestSeq = ++this.pathContextRequestSeq;
    this.pathContext = null;
    this.pathContextSettled = false;

    try {
      if (!courseId || !publicId) return;

      const journey = await this.getJourneyOrNull(publicId);
      if (requestSeq !== this.pathContextRequestSeq) return;

      this.pathContext = journey ? this.buildPathContext(courseId, journey) : null;
    } finally {
      if (requestSeq === this.pathContextRequestSeq) this.pathContextSettled = true;
    }
  }

  /** The journey for a path, from cache when possible; null when it cannot be read. */
  private async getJourneyOrNull(pathId: string): Promise<PathJourney | null> {
    try {
      return await this.fetchJourney(pathId);
    } catch {
      return null;
    }
  }

  /** Builds the in-course widget data, or null when the course is not in the journey. */
  private buildPathContext(courseId: string, journey: PathJourney): CourseInPathContext | null {
    const current = journey.courses.find((course) => course.courseId === courseId);
    if (!current) return null;

    const nodes: CourseInPathNode[] = journey.courses.map((course) => ({
      title: course.title,
      state: course.status,
      courseId: course.courseId,
      href: getStudentCourseContinuePath(course.courseId, journey.path.publicId ?? journey.path.id)
    }));
    const nextCourse = journey.courses
      .filter((course) => course.position > current.position && !course.isComplete)
      .sort((a, b) => a.position - b.position)[0];
    const unlocksAfterCurrent = journey.courses.every(
      (course) => course.position >= (nextCourse?.position ?? 0) || course.isComplete || course.courseId === courseId
    );

    return {
      courseId,
      pathName: journey.path.name,
      pathHref: `/lms/paths/${journey.path.publicId ?? journey.path.id}`,
      nodes,
      currentPosition: current.position,
      next: nextCourse
        ? {
            position: nextCourse.position,
            title: nextCourse.title,
            courseId: nextCourse.courseId,
            isUnlocked: nextCourse.isUnlocked,
            href: getStudentCourseContinuePath(nextCourse.courseId, journey.path.publicId ?? journey.path.id),
            unlocksAfterCurrent,
            remainingLessons: Math.max(0, current.lessonsTotal - current.lessonsCompleted),
            remainingExercises: Math.max(0, current.exercisesTotal - current.exercisesCompleted)
          }
        : null,
      isPathComplete: journey.isComplete && journey.completedCourses === journey.totalCourses,
      isPaused: journey.isPaused,
      current: {
        requirement: current.requirement,
        dueAt: current.dueAt,
        isComplete: current.isComplete
      }
    };
  }

  /** Fetches published paths the learner has not joined, finished ones excluded too. */
  private async fetchRecommendedPaths(limit: number) {
    return this.execute<ListRecommendedLearningPathsRequest>({
      requestFn: () => classroomio.organization['learning-paths'].recommended.$get({ query: { limit: String(limit) } }),
      logContext: 'loading recommended learning paths'
    });
  }

  /**
   * Loads the Explore page's paths for `orgId`. Another organization's list is
   * cleared at once. A failed refresh keeps the same organization's list and
   * sets `recommendedLoadFailed`.
   */
  async loadRecommendedPaths(orgId: string, limit = 100): Promise<void> {
    const requestSeq = ++this.recommendedRequestSeq;
    if (this.recommendedOrgId !== orgId) {
      this.recommendedOrgId = orgId;
      this.recommendedPaths = null;
      this.publishedPathCount = 0;
      this.recommendedLoadFailed = false;
    }

    this.isLoadingRecommended = true;
    const response = await this.fetchRecommendedPaths(limit);
    if (requestSeq !== this.recommendedRequestSeq) return;

    this.isLoadingRecommended = false;
    if (!response) {
      this.recommendedLoadFailed = true;
      return;
    }

    this.recommendedPaths = response.data;
    this.publishedPathCount = response.catalogTotal;
    this.recommendedLoadFailed = false;
  }

  /** Loads the few paths Home suggests in its explore strip for `orgId`, clearing another organization's. */
  async loadExplorePaths(orgId: string, limit = 3): Promise<void> {
    const requestSeq = ++this.exploreRequestSeq;
    if (this.explorePathsOrgId !== orgId) {
      this.explorePathsOrgId = orgId;
      this.explorePaths = [];
    }

    const response = await this.fetchRecommendedPaths(limit);
    if (requestSeq !== this.exploreRequestSeq || !response) return;

    this.explorePaths = response.data.map((path) => ({
      id: path.publicId ?? path.id,
      name: path.name,
      description: path.description ?? '',
      coverImage: path.coverImage ?? undefined,
      courseCount: path.courseCount ?? 0,
      href: `/lms/paths/${path.publicId ?? path.id}`
    }));
  }

  async enroll(pathId: string): Promise<boolean> {
    let enrolled = false;
    await this.execute<EnrollInLearningPathRequest>({
      requestFn: () => classroomio['learning-path'][':pathId'].enroll.$post({ param: { pathId }, json: {} }),
      logContext: 'enrolling in learning path',
      onSuccess: () => {
        enrolled = true;
      }
    });

    return enrolled;
  }

  /**
   * Public-site enrollment with a usable result. The plain enroll() only
   * reports true/false; the org-site enroll page needs the failure reason to
   * show paid, invite-only and limit states instead of a dead button.
   */
  async enrollFromPublicPage(pathId: string): Promise<{ enrolled: boolean; error: string | null }> {
    let enrolled = false;
    let failureMessage: string | null = null;
    await this.execute<EnrollInLearningPathRequest>({
      requestFn: () => classroomio['learning-path'][':pathId'].enroll.$post({ param: { pathId }, json: {} }),
      logContext: 'enrolling in learning path',
      onSuccess: () => {
        enrolled = true;
      },
      onError: (error) => {
        let message: string;
        if (error.code === ErrorCodes.EMAIL_NOT_VERIFIED) {
          message = t.get('invite.invitations.verify_to_accept');
        } else if (error.code === ErrorCodes.UPGRADE_REQUIRED) {
          message = t.get('course.navItem.landing_page.enroll_page.student_limit_reached', {
            orgName: get(currentOrg)?.name ?? ''
          });
        } else if (error.code === ErrorCodes.VALIDATION_ERROR) {
          message = t.get('course.navItem.landing_page.enroll_page.requires_payment_or_invite');
        } else if (error.code === ErrorCodes.FORBIDDEN) {
          message = t.get('course.navItem.landing_page.pricing_section.not_accepting');
        } else {
          message = t.get('snackbar.invite.failed_join');
        }

        failureMessage = message;
        snackbar.error(message);
      }
    });

    return { enrolled, error: failureMessage };
  }

  /**
   * Records that the learner opened a course through the path, which completes a course with no requirement.
   * With `refresh`, drops cached journeys and reloads the in-course path widget so it shows the new state.
   */
  async markCourseOpened(pathId: string, courseId: string, options: { refresh?: boolean } = {}): Promise<void> {
    let opened = false;
    await this.execute<MarkPathCourseOpenedRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['courses'][':courseId']['open'].$post({
          param: { pathId, courseId }
        }),
      logContext: 'recording a course opened through a learning path',
      onSuccess: () => {
        opened = true;
      }
    });
    if (!opened || !options.refresh) return;

    this.invalidateJourneyCache();

    if (this.pathContext?.courseId === courseId) {
      await this.loadPathContext(courseId, pathId);
    }

    const certificatesRefreshed = this.listCertificates();
    const learningRefreshed = Promise.all([myLearningFeed.refresh(), currentlyLearningFeed.refresh()]);

    await Promise.all([certificatesRefreshed, learningRefreshed]);
  }

  async downloadCertificate(pathId: string, name: string, format: 'pdf' | 'png'): Promise<void> {
    if (!pathId || this.isDownloadingCertificate) return;

    this.isDownloadingCertificate = true;
    try {
      const response =
        format === 'png'
          ? await classroomio['learning-path'][':pathId']['download']['certificate']['png'].$post({
              param: { pathId },
              json: {}
            })
          : await classroomio['learning-path'][':pathId']['download']['certificate'].$post({
              param: { pathId },
              json: {}
            });
      if (!response.ok) {
        throw new Error(`Certificate download failed: ${response.status}`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(new Blob([blob], { type: format === 'png' ? 'image/png' : 'application/pdf' }));
      const link = document.createElement('a');
      document.body.append(link);
      link.download = `certificate-${slugifyForFilename(name || 'learning-path')}.${format}`;
      link.href = url;
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading learning path certificate:', error);
      snackbar.error('course.navItem.certificates.unexpected_error');
    } finally {
      this.isDownloadingCertificate = false;
    }
  }

  async loadCatalogPaths(limit = 100): Promise<void> {
    const siteName = get(currentOrg)?.siteName;
    if (!siteName) return;

    const response = await this.execute<ListPublicLearningPathsRequest>({
      requestFn: () =>
        classroomio.organization['learning-paths'].public.$get({ query: { siteName, limit: String(limit) } }),
      logContext: 'loading path catalog'
    });
    this.catalogPaths = response?.data?.learningPaths ?? [];
  }

  async loadPublicPathDetail(slug: string): Promise<void> {
    const organizationId = get(currentOrg)?.id;
    this.publicPathDetail = null;
    if (!slug || !organizationId) return;

    const requestSeq = ++this.publicDetailRequestSeq;
    this.isLoadingPublicPathDetail = true;
    try {
      const response = await this.execute<GetPublicLearningPathRequest>({
        requestFn: () =>
          classroomio['learning-path'].public[':slug'].$get({ param: { slug }, query: { organizationId } }),
        logContext: 'loading public path detail'
      });
      if (requestSeq !== this.publicDetailRequestSeq) return;

      this.publicPathDetail = response?.data ?? null;
    } finally {
      this.isLoadingPublicPathDetail = false;
    }
  }

  clearPublicPathDetail(): void {
    this.publicDetailRequestSeq += 1;
    this.publicPathDetail = null;
  }
}

export const learnerPathStore = /* @__PURE__ */ new LearnerPathStore();
