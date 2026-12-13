import { beforeEach, describe, expect, it, vi } from 'vitest';

const { journeyGet, recommendedGet, orgState } = vi.hoisted(() => ({
  journeyGet: vi.fn(),
  recommendedGet: vi.fn(),
  orgState: { id: 'org-1' }
}));

vi.mock('$lib/utils/services/api', () => {
  class BaseApiWithErrors {
    isLoading = false;
    error: string | null = null;
    success = false;
    errors: Record<string, string> = {};

    async execute({
      requestFn,
      onError
    }: {
      requestFn: () => Promise<{ status?: number; json: () => Promise<unknown> }>;
      onError?: (error: { message: string; status?: number; code?: string }) => void;
    }) {
      try {
        const response = await requestFn();
        const result = (await response.json()) as { success: boolean; code?: string };
        if (result.success) return result;

        onError?.({ message: 'failed', status: response.status, code: result.code });
      } catch (error) {
        onError?.({ message: error instanceof Error ? error.message : 'failed' });
      }

      return undefined;
    }
  }

  return {
    ApiError: class extends Error {},
    BaseApiWithErrors,
    classroomio: {
      'learning-path': { ':pathId': { journey: { $get: journeyGet } } },
      organization: { 'learning-paths': { recommended: { $get: recommendedGet } } }
    }
  };
});

vi.mock('$features/ui/sidebar/org-sidebar/org-nav-counts.svelte', () => ({ orgNavCountsApi: {} }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: vi.fn(), success: vi.fn() } }));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));
vi.mock('$lib/utils/validation', () => ({ mapZodErrorsToTranslations: vi.fn() }));
vi.mock('$lib/utils/store/org', () => ({
  currentOrg: {
    subscribe(run: (value: { id: string }) => void) {
      run({ id: orgState.id });

      return () => {};
    }
  }
}));

import { learnerPathStore } from './learning-path.svelte';

function journeyCourse(position: number, overrides: Record<string, unknown> = {}) {
  return {
    courseId: `course-${position}`,
    title: `Course ${position}`,
    position,
    status: 'NOT_STARTED',
    isComplete: false,
    isUnlocked: true,
    lessonsTotal: 4,
    lessonsCompleted: 0,
    exercisesTotal: 1,
    exercisesCompleted: 0,
    ...overrides
  };
}

function serveJourney(pathId: string, courseCount: number) {
  const courses = Array.from({ length: courseCount }, (_, index) => journeyCourse(index + 1));
  journeyGet.mockResolvedValue({
    json: async () => ({
      success: true,
      data: { path: { id: pathId, publicId: 'PathA001', name: 'Onboarding' }, courses, isComplete: false }
    })
  });
}

function recommendedPath(id: string) {
  return {
    id,
    publicId: `${id}-public`,
    name: `Path ${id}`,
    description: null,
    coverImage: null,
    courseCount: 2,
    previewCourses: []
  };
}

function serveRecommended(paths: unknown[], catalogTotal: number) {
  recommendedGet.mockResolvedValue({
    json: async () => ({ success: true, data: paths, pagination: { page: 1 }, catalogTotal })
  });
}

beforeEach(() => {
  journeyGet.mockReset();
  recommendedGet.mockReset();
  orgState.id = 'org-1';
  learnerPathStore.invalidateJourneyCache();
});

describe('learnerPathStore.loadPathContext', () => {
  it('shows no path ribbon when the URL names no path, without reading any journey', async () => {
    await learnerPathStore.loadPathContext('course-2');

    expect(journeyGet).not.toHaveBeenCalled();
    expect(learnerPathStore.pathContext).toBeNull();
    expect(learnerPathStore.pathContextSettled).toBe(true);
  });

  it('builds the ribbon from the journey of the path in the URL', async () => {
    serveJourney('path-a', 3);

    await learnerPathStore.loadPathContext('course-2', 'PathA001');

    expect(journeyGet).toHaveBeenCalledWith({ param: { pathId: 'PathA001' } });
    expect(learnerPathStore.pathContext).toMatchObject({
      courseId: 'course-2',
      pathName: 'Onboarding',
      pathHref: '/lms/paths/PathA001',
      currentPosition: 2,
      next: {
        courseId: 'course-3',
        position: 3,
        unlocksAfterCurrent: false,
        remainingLessons: 4,
        remainingExercises: 1
      }
    });
    expect(learnerPathStore.pathContext?.nodes).toHaveLength(3);
    expect(learnerPathStore.pathContextSettled).toBe(true);
  });

  it('counts what is left in the current course, and says when an earlier unfinished course keeps the next one locked', async () => {
    const courses = [
      journeyCourse(1),
      journeyCourse(2, { lessonsCompleted: 3 }),
      journeyCourse(3, { isUnlocked: false, status: 'LOCKED' })
    ];
    journeyGet.mockResolvedValue({
      json: async () => ({
        success: true,
        data: { path: { id: 'path-b', publicId: 'PathB001', name: 'Onboarding' }, courses, isComplete: false }
      })
    });

    await learnerPathStore.loadPathContext('course-2', 'PathB001');

    expect(learnerPathStore.pathContext?.next).toMatchObject({
      courseId: 'course-3',
      isUnlocked: false,
      unlocksAfterCurrent: false,
      remainingLessons: 1,
      remainingExercises: 1
    });
  });

  it('shows no ribbon when the path in the URL does not hold the course', async () => {
    serveJourney('path-a', 2);

    await learnerPathStore.loadPathContext('course-9', 'PathA001');

    expect(learnerPathStore.pathContext).toBeNull();
    expect(learnerPathStore.pathContextSettled).toBe(true);
  });

  it('clears a previous ribbon when the next course is opened without a path', async () => {
    serveJourney('path-a', 2);
    await learnerPathStore.loadPathContext('course-1', 'PathA001');
    expect(learnerPathStore.pathContext).not.toBeNull();

    await learnerPathStore.loadPathContext('course-1');

    expect(learnerPathStore.pathContext).toBeNull();
  });
});

describe('learnerPathStore journey cache', () => {
  it('reuses a cached journey for the ribbon within the same organization', async () => {
    serveJourney('path-a', 2);

    await learnerPathStore.loadPathContext('course-1', 'PathA001');
    await learnerPathStore.loadPathContext('course-2', 'PathA001');

    expect(journeyGet).toHaveBeenCalledTimes(1);
  });

  it('reads the journey again when the current organization changes', async () => {
    serveJourney('path-a', 2);
    await learnerPathStore.loadPathContext('course-1', 'PathA001');

    orgState.id = 'org-2';
    await learnerPathStore.loadPathContext('course-1', 'PathA001');

    expect(journeyGet).toHaveBeenCalledTimes(2);
  });

  it('opens the path page from a fresh journey even when one is cached', async () => {
    serveJourney('path-a', 2);
    await learnerPathStore.loadPathContext('course-1', 'PathA001');

    const courses = [journeyCourse(1, { status: 'COMPLETED', isComplete: true }), journeyCourse(2)];
    journeyGet.mockResolvedValue({
      json: async () => ({
        success: true,
        data: { path: { id: 'path-a', publicId: 'PathA001', name: 'Onboarding' }, courses, isComplete: false }
      })
    });
    const journey = await learnerPathStore.ensureSelectedPath('PathA001');

    expect(journeyGet).toHaveBeenCalledTimes(2);
    expect(journey?.courses[0].isComplete).toBe(true);
    expect(learnerPathStore.selectedJourney?.courses[0].isComplete).toBe(true);
  });

  it('keeps the cached journey on the path page when a fresh read fails on the server', async () => {
    serveJourney('path-a', 2);
    await learnerPathStore.loadPathContext('course-1', 'PathA001');
    journeyGet.mockResolvedValue({ status: 500, json: async () => ({ success: false }) });

    const journey = await learnerPathStore.ensureSelectedPath('PathA001');

    expect(journey?.path.id).toBe('path-a');
    expect(learnerPathStore.selectedJourney?.path.id).toBe('path-a');
    expect(learnerPathStore.selectedJourneyLoadFailed).toBe(true);
  });

  it('reports a network failure with no cached journey as a failed load, not a missing path', async () => {
    journeyGet.mockRejectedValue(new Error('offline'));

    const journey = await learnerPathStore.ensureSelectedPath('PathA001');

    expect(journey).toBeNull();
    expect(learnerPathStore.selectedJourney).toBeNull();
    expect(learnerPathStore.selectedJourneyLoadFailed).toBe(true);
  });

  it('clears the path page on a not-found answer, without reporting a failed load', async () => {
    serveJourney('path-a', 2);
    await learnerPathStore.loadPathContext('course-1', 'PathA001');
    journeyGet.mockResolvedValue({
      status: 404,
      json: async () => ({ success: false, code: 'LEARNING_PATH_MEMBER_NOT_FOUND' })
    });

    const journey = await learnerPathStore.ensureSelectedPath('PathA001');

    expect(journey).toBeNull();
    expect(learnerPathStore.selectedJourney).toBeNull();
    expect(learnerPathStore.selectedJourneyLoadFailed).toBe(false);
  });

  it('serves the ribbon from the journey the path page last read', async () => {
    serveJourney('path-a', 2);
    await learnerPathStore.ensureSelectedPath('PathA001');

    await learnerPathStore.loadPathContext('course-1', 'PathA001');

    expect(journeyGet).toHaveBeenCalledTimes(1);
  });
});

describe('learnerPathStore recommended paths', () => {
  it('loads the Explore list and the published total from the server', async () => {
    serveRecommended([recommendedPath('a'), recommendedPath('b')], 5);

    await learnerPathStore.loadRecommendedPaths('org-list');

    expect(recommendedGet).toHaveBeenCalledWith({ query: { limit: '100' } });
    expect(learnerPathStore.recommendedPaths?.map((path) => path.id)).toEqual(['a', 'b']);
    expect(learnerPathStore.publishedPathCount).toBe(5);
    expect(learnerPathStore.isLoadingRecommended).toBe(false);
    expect(learnerPathStore.recommendedLoadFailed).toBe(false);
  });

  it("keeps the same organization's Explore list and flags the failure when a reload fails", async () => {
    serveRecommended([recommendedPath('a')], 1);
    await learnerPathStore.loadRecommendedPaths('org-reload');

    recommendedGet.mockResolvedValue({ json: async () => ({ success: false }) });
    await learnerPathStore.loadRecommendedPaths('org-reload');

    expect(learnerPathStore.recommendedPaths?.map((path) => path.id)).toEqual(['a']);
    expect(learnerPathStore.recommendedLoadFailed).toBe(true);
  });

  it("never shows another organization's Explore list, even when the new organization's request fails", async () => {
    serveRecommended([recommendedPath('a')], 1);
    await learnerPathStore.loadRecommendedPaths('org-a');

    recommendedGet.mockResolvedValue({ json: async () => ({ success: false }) });
    await learnerPathStore.loadRecommendedPaths('org-b');

    expect(learnerPathStore.recommendedPaths).toBeNull();
    expect(learnerPathStore.publishedPathCount).toBe(0);
    expect(learnerPathStore.recommendedLoadFailed).toBe(true);
  });

  it("maps Home's explore strip from the same server list", async () => {
    serveRecommended([recommendedPath('a')], 3);

    await learnerPathStore.loadExplorePaths('org-strip');

    expect(recommendedGet).toHaveBeenCalledWith({ query: { limit: '3' } });
    expect(learnerPathStore.explorePaths).toEqual([
      {
        id: 'a-public',
        name: 'Path a',
        description: '',
        coverImage: undefined,
        courseCount: 2,
        href: '/lms/paths/a-public'
      }
    ]);
  });

  it("clears Home's explore strip when another organization's request fails", async () => {
    serveRecommended([recommendedPath('a')], 3);
    await learnerPathStore.loadExplorePaths('org-strip-a');

    recommendedGet.mockResolvedValue({ json: async () => ({ success: false }) });
    await learnerPathStore.loadExplorePaths('org-strip-b');

    expect(learnerPathStore.explorePaths).toEqual([]);
  });
});
