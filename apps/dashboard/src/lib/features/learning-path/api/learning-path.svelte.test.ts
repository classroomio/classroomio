import { beforeEach, describe, expect, it, vi } from 'vitest';

const { journeyGet, recommendedGet } = vi.hoisted(() => ({
  journeyGet: vi.fn(),
  recommendedGet: vi.fn()
}));

vi.mock('$lib/utils/services/api', () => {
  class BaseApiWithErrors {
    isLoading = false;
    error: string | null = null;
    success = false;
    errors: Record<string, string> = {};

    async execute({ requestFn }: { requestFn: () => Promise<{ json: () => Promise<unknown> }> }) {
      const response = await requestFn();
      const result = (await response.json()) as { success: boolean };

      return result.success ? result : undefined;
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
      run({ id: 'org-1' });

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
