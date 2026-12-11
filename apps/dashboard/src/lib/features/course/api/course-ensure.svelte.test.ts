import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCourse = vi.hoisted(() => vi.fn());
const snackbarError = vi.hoisted(() => vi.fn());

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$features/ui/snackbar/store', () => ({
  snackbar: { error: snackbarError, info: vi.fn(), success: vi.fn(), loading: vi.fn() }
}));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));
vi.mock('$features/ui/sidebar/org-sidebar/org-nav-counts.svelte', () => ({ orgNavCountsApi: {} }));
vi.mock('../store/public-conversion.svelte', () => ({ publicConversionFlow: {} }));
vi.mock('./courses.svelte', () => ({ coursesApi: {} }));
vi.mock('$lib/utils/store/org', async () => {
  const { writable } = await import('svelte/store');

  return { currentOrg: writable({ id: 'org-1' }) };
});
vi.mock('$lib/utils/store/user', async () => {
  const { writable } = await import('svelte/store');

  return { profile: writable({ id: 'profile-1' }) };
});
vi.mock('$lib/utils/services/api', async () => {
  const base = await vi.importActual<typeof import('$lib/utils/services/api/base.svelte')>(
    '$lib/utils/services/api/base.svelte'
  );
  const errors = await vi.importActual<typeof import('$lib/utils/services/api/errors')>(
    '$lib/utils/services/api/errors'
  );

  return { ...base, ...errors, classroomio: { course: { ':courseId': { $get: getCourse } } } };
});

import { CourseApi } from './course.svelte';

function courseOf(courseId: string) {
  return {
    id: courseId,
    title: courseId,
    group: { id: `group-${courseId}`, members: [] },
    content: { grouped: false, sections: [], items: [] }
  };
}

function okResponse(courseId: string) {
  return new Response(JSON.stringify({ success: true, data: courseOf(courseId) }));
}

function errorResponse(status: number, code?: string) {
  return new Response(JSON.stringify({ success: false, error: 'Request failed', code }), { status });
}

describe('CourseApi.ensureCourse', () => {
  beforeEach(() => {
    getCourse.mockReset();
    snackbarError.mockReset();
  });

  it('replaces the loaded course when switching to another course', async () => {
    getCourse.mockImplementation(async ({ param }) => okResponse(param.courseId));
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    const result = await api.ensureCourse('course-b', 'profile-1');

    expect(result?.id).toBe('course-b');
    expect(api.course?.id).toBe('course-b');
    expect(getCourse).toHaveBeenCalledTimes(2);

    await api.ensureCourse('course-b', 'profile-1');
    expect(getCourse).toHaveBeenCalledTimes(2);
  });

  it('stops requesting a course after three failed loads', async () => {
    getCourse.mockImplementation(async () => errorResponse(500));
    const api = new CourseApi();

    for (let attempt = 0; attempt < 6; attempt++) {
      await api.ensureCourse('course-a', 'profile-1');
    }

    expect(getCourse).toHaveBeenCalledTimes(3);
  });

  it('does not retry a rate-limited course load until it is refreshed', async () => {
    getCourse.mockImplementation(async () => errorResponse(429));
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    await api.ensureCourse('course-a', 'profile-1');

    expect(getCourse).toHaveBeenCalledTimes(1);
    expect(snackbarError).not.toHaveBeenCalled();

    getCourse.mockImplementation(async ({ param }) => okResponse(param.courseId));
    const refreshed = await api.refreshCourse('course-a', 'profile-1');

    expect(refreshed?.id).toBe('course-a');
    expect(getCourse).toHaveBeenCalledTimes(2);
  });

  it('shows the error again when returning to a course that stopped loading', async () => {
    getCourse.mockImplementation(async ({ param }) =>
      param.courseId === 'course-a' ? errorResponse(429) : okResponse(param.courseId)
    );
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    await api.ensureCourse('course-b', 'profile-1');
    expect(api.loadError).toBeNull();

    const result = await api.ensureCourse('course-a', 'profile-1');

    expect(result).toBeNull();
    expect(api.loadError).toBeTruthy();
    expect(getCourse).toHaveBeenCalledTimes(2);
  });

  it('does not let a background refresh of another course replace the selected one', async () => {
    getCourse.mockImplementation(async ({ param }) => okResponse(param.courseId));
    const api = new CourseApi();

    await api.ensureCourse('course-b', 'profile-1');
    const refreshed = await api.get('course-a');

    expect(refreshed).toBeNull();
    expect(api.course?.id).toBe('course-b');
  });

  it('keeps the stopped course selected when a pending load of another course finishes', async () => {
    let finishCourseB: (() => void) | undefined;
    getCourse.mockImplementation(({ param }) => {
      if (param.courseId === 'course-a') return Promise.resolve(errorResponse(429));

      return new Promise((resolve) => {
        finishCourseB = () => resolve(okResponse(param.courseId));
      });
    });
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    const pendingCourseB = api.ensureCourse('course-b', 'profile-1');
    await api.ensureCourse('course-a', 'profile-1');
    finishCourseB?.();
    await pendingCourseB;

    expect(api.course?.id).not.toBe('course-b');
    expect(api.loadError).toBeTruthy();
  });

  it('clears another course not-found state when showing a stopped course error', async () => {
    getCourse.mockImplementation(async ({ param }) =>
      param.courseId === 'course-a' ? errorResponse(429) : errorResponse(404, 'COURSE_NOT_FOUND')
    );
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    await api.ensureCourse('course-b', 'profile-1');
    await api.ensureCourse('course-a', 'profile-1');

    expect(api.isNotFound).toBe(false);
    expect(api.loadError).toBeTruthy();
  });

  it('counts a rate limit from the course own response when loads overlap', async () => {
    let failCourseA: (() => void) | undefined;
    getCourse.mockImplementation(({ param }) => {
      if (param.courseId === 'course-b') return Promise.resolve(errorResponse(500));

      return new Promise((resolve) => {
        failCourseA = () => resolve(errorResponse(429));
      });
    });
    const api = new CourseApi();

    const pendingCourseA = api.ensureCourse('course-a', 'profile-1');
    await Promise.resolve();
    failCourseA?.();
    await api.ensureCourse('course-b', 'profile-1');
    await pendingCourseA;
    await api.ensureCourse('course-a', 'profile-1');

    expect(getCourse.mock.calls.filter(([request]) => request.param.courseId === 'course-a')).toHaveLength(1);
  });

  it('keeps a cached course when a pending load of the course the user left finishes', async () => {
    let finishCourseB: (() => void) | undefined;
    getCourse.mockImplementation(({ param }) => {
      if (param.courseId === 'course-a') return Promise.resolve(okResponse(param.courseId));

      return new Promise((resolve) => {
        finishCourseB = () => resolve(okResponse(param.courseId));
      });
    });
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    const pendingCourseB = api.ensureCourse('course-b', 'profile-1');
    await api.ensureCourse('course-a', 'profile-1');
    finishCourseB?.();
    await pendingCourseB;

    expect(api.course?.id).toBe('course-a');
  });

  it('does not let a refresh after editing another course replace the open one', async () => {
    getCourse.mockImplementation(async ({ param }) => okResponse(param.courseId));
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    await api.ensureCourse('course-b', 'profile-1');
    const refreshed = await api.refreshCourse('course-a', 'profile-1');

    expect(refreshed).toBeNull();
    expect(api.course?.id).toBe('course-b');
    expect(getCourse).toHaveBeenCalledTimes(2);
  });

  it('does not count a successful load of a course the user left as a failed attempt', async () => {
    const pendingLoads: Array<() => void> = [];
    getCourse.mockImplementation(({ param }) => {
      if (param.courseId === 'course-a') return Promise.resolve(okResponse(param.courseId));

      return new Promise((resolve) => {
        pendingLoads.push(() => resolve(okResponse(param.courseId)));
      });
    });
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    for (let cycle = 0; cycle < 3; cycle++) {
      const pendingCourseB = api.ensureCourse('course-b', 'profile-1');
      await api.ensureCourse('course-a', 'profile-1');
      pendingLoads.shift()?.();
      await pendingCourseB;
    }

    const callsBefore = getCourse.mock.calls.length;
    const pendingCourseB = api.ensureCourse('course-b', 'profile-1');
    pendingLoads.shift()?.();
    const result = await pendingCourseB;

    expect(getCourse.mock.calls.length).toBe(callsBefore + 1);
    expect(result?.id).toBe('course-b');
    expect(api.loadError).toBeNull();
  });

  it('lets a refresh reload a course that was applied from preloaded data', async () => {
    getCourse.mockImplementation(async ({ param }) => okResponse(param.courseId));
    const api = new CourseApi();

    await api.ensureCourse('course-a', 'profile-1');
    api.setCourse(courseOf('course-b') as never, 'profile-1');
    const refreshed = await api.refreshCourse('course-b', 'profile-1');

    expect(refreshed?.id).toBe('course-b');
    expect(getCourse).toHaveBeenLastCalledWith(expect.objectContaining({ param: { courseId: 'course-b' } }));
  });

  it('counts each overlapping request for the same course by its own error', async () => {
    const pendingCourseALoads: Array<(response: Response) => void> = [];
    getCourse.mockImplementation(({ param }) => {
      if (param.courseId === 'course-b') return Promise.resolve(okResponse(param.courseId));

      return new Promise((resolve) => pendingCourseALoads.push(resolve));
    });
    const api = new CourseApi();

    const firstCourseA = api.ensureCourse('course-a', 'profile-1');
    await api.ensureCourse('course-b', 'profile-1');
    const secondCourseA = api.ensureCourse('course-a', 'profile-1');
    await Promise.resolve();
    pendingCourseALoads[0]?.(errorResponse(429));
    pendingCourseALoads[1]?.(errorResponse(500));
    await Promise.all([firstCourseA, secondCourseA]);

    const courseACalls = () => getCourse.mock.calls.filter(([request]) => request.param.courseId === 'course-a');
    const callsBefore = courseACalls().length;
    await api.ensureCourse('course-a', 'profile-1');

    expect(courseACalls()).toHaveLength(callsBefore);
  });

  it('ignores a failed request for a course that a newer request already loaded', async () => {
    const pendingCourseALoads: Array<(response: Response) => void> = [];
    getCourse.mockImplementation(({ param }) => {
      if (param.courseId === 'course-b') return Promise.resolve(okResponse(param.courseId));

      return new Promise((resolve) => pendingCourseALoads.push(resolve));
    });
    const api = new CourseApi();

    const firstCourseA = api.ensureCourse('course-a', 'profile-1');
    await api.ensureCourse('course-b', 'profile-1');
    const secondCourseA = api.ensureCourse('course-a', 'profile-1');
    await Promise.resolve();
    pendingCourseALoads[1]?.(okResponse('course-a'));
    await secondCourseA;
    pendingCourseALoads[0]?.(errorResponse(429));
    await firstCourseA;

    await api.ensureCourse('course-b', 'profile-1');
    getCourse.mockImplementation(({ param }) => Promise.resolve(okResponse(param.courseId)));
    const reopened = await api.ensureCourse('course-a', 'profile-1');

    expect(reopened?.id).toBe('course-a');
    expect(api.loadError).toBeNull();
  });

  it('keeps the newest success when an older success for the course finishes later', async () => {
    const pendingCourseALoads: Array<(response: Response) => void> = [];
    getCourse.mockImplementation(({ param }) => {
      if (param.courseId !== 'course-a') return Promise.resolve(okResponse(param.courseId));

      return new Promise((resolve) => pendingCourseALoads.push(resolve));
    });
    const api = new CourseApi();

    const firstCourseA = api.ensureCourse('course-a', 'profile-1');
    await api.ensureCourse('course-b', 'profile-1');
    const secondCourseA = api.ensureCourse('course-a', 'profile-1');
    await Promise.resolve();
    await api.ensureCourse('course-c', 'profile-1');
    const thirdCourseA = api.ensureCourse('course-a', 'profile-1');
    await Promise.resolve();
    pendingCourseALoads[2]?.(okResponse('course-a'));
    await thirdCourseA;
    pendingCourseALoads[0]?.(okResponse('course-a'));
    await firstCourseA;
    pendingCourseALoads[1]?.(errorResponse(429));
    await secondCourseA;

    await api.ensureCourse('course-b', 'profile-1');
    getCourse.mockImplementation(({ param }) => Promise.resolve(okResponse(param.courseId)));
    const reopened = await api.ensureCourse('course-a', 'profile-1');

    expect(reopened?.id).toBe('course-a');
    expect(api.loadError).toBeNull();
  });
});
