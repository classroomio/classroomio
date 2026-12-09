import { BaseApi, classroomio } from '$lib/utils/services/api';
import { cohortApi } from '$features/cohort/api';

import type { CourseCohortLink, GetCourseCohortsRequest, RunCourseCohortInput } from '../utils/types';

/** The cohorts one course is linked to, for staff screens outside the course page. */
export class CourseCohortsApi extends BaseApi {
  /** Null until the first response for `courseId` arrives. */
  links = $state<CourseCohortLink[] | null>(null);
  courseId = $state('');
  isRunning = $state(false);

  async load(courseId: string) {
    this.courseId = courseId;
    this.links = null;

    await this.execute<GetCourseCohortsRequest>({
      requestFn: () => classroomio.course[':courseId'].cohorts.$get({ param: { courseId } }),
      logContext: 'listing course cohorts',
      onSuccess: (response) => {
        if (this.courseId === courseId) this.links = response.data;
      },
      onError: () => {
        if (this.courseId === courseId) this.links = [];
      }
    });
  }

  /**
   * Starts a cohort on the course: creates the cohort when `cohortId` is null, then links the course to it.
   * Returns the cohort id, or null when either step failed.
   */
  async runCohort(input: RunCourseCohortInput): Promise<string | null> {
    this.isRunning = true;

    try {
      const cohortId = input.cohortId ?? (await cohortApi.createCohort({ name: input.name.trim() }));
      if (!cohortId) return null;

      const linked = await cohortApi.addCourse(cohortId, {
        courseId: input.courseId,
        startsAt: input.startsAt,
        copyScheduleFromCohortId: input.copyScheduleFromCohortId ?? undefined
      });

      return linked ? cohortId : null;
    } finally {
      this.isRunning = false;
    }
  }
}

export const courseCohortsApi = /* @__PURE__ */ new CourseCohortsApi();
