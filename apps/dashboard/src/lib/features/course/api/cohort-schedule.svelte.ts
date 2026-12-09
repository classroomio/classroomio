import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { SvelteMap } from 'svelte/reactivity';
import { ZUpdateCohortSchedule, type TCohortScheduleItem } from '@cio/utils/validation/cohort';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { snackbar } from '$features/ui/snackbar/store';
import type { CohortSchedule, GetCohortScheduleRequest, UpdateCohortScheduleRequest } from '../utils/types';

/**
 * Loads and saves the schedule each linked cohort keeps for a course's lessons and exercises.
 */
export class CohortScheduleApi extends BaseApiWithErrors {
  schedules = new SvelteMap<string, CohortSchedule>();
  savingCohortId = $state<string | null>(null);

  async load(cohortIds: string[], courseId: string) {
    await Promise.all(cohortIds.map((cohortId) => this.loadOne(cohortId, courseId)));
  }

  private async loadOne(cohortId: string, courseId: string) {
    await this.execute<GetCohortScheduleRequest>({
      requestFn: () =>
        classroomio.cohort[':cohortId'].courses[':courseId'].schedule.$get({ param: { cohortId, courseId } }),
      logContext: 'loading cohort schedule',
      onSuccess: (response) => {
        this.schedules.set(cohortId, response.data);
      }
    });
  }

  /** Saves one item's schedule for a cohort. Returns true on success. */
  async save(cohortId: string, courseId: string, item: TCohortScheduleItem): Promise<boolean> {
    const parsed = ZUpdateCohortSchedule.safeParse({ items: [item] });
    if (!parsed.success) {
      this.errors = mapZodErrorsToTranslations(parsed.error);
      return false;
    }

    this.savingCohortId = cohortId;
    let saved = false;

    try {
      await this.execute<UpdateCohortScheduleRequest>({
        requestFn: () =>
          classroomio.cohort[':cohortId'].courses[':courseId'].schedule.$put({
            param: { cohortId, courseId },
            json: parsed.data
          }),
        logContext: 'saving cohort schedule',
        onSuccess: (response) => {
          this.schedules.set(cohortId, response.data);
          this.errors = {};
          saved = true;
          snackbar.success('course.cohorts.schedule.saved');
        },
        onError: (error) => {
          snackbar.error(error.message || 'course.cohorts.schedule.save_failed');
        }
      });
    } finally {
      this.savingCohortId = null;
    }

    return saved;
  }
}

export const cohortScheduleApi = /* @__PURE__ */ new CohortScheduleApi();
