import { BaseApi, classroomio } from '$lib/utils/services/api';
import type {
  AddableCoursesQuery,
  AvailableTemplateSuccess,
  CoursePickerSource,
  GetCohortAddableCoursesRequest,
  GetPathAddableCoursesRequest,
  ListAvailableTemplatesRequest
} from '$features/course/utils/types';

/** A row the picker can list: cohort/path courses and templates share these fields. */
export type PickerItem = { id: string; title: string | null; description: string | null; type: string | null };

export type PickerPage = {
  data: PickerItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

/**
 * Loads pages for the add-courses picker. The server pages, searches and
 * leaves out courses the target cannot add, so nothing is filtered here.
 * Create one per picker: its loading state must not be shared with the
 * cohort or path API whose `isLoading` drives the Add button.
 */
export class CoursePickerApi extends BaseApi {
  async listAddableCourses(
    source: CoursePickerSource,
    query: AddableCoursesQuery,
    signal?: AbortSignal
  ): Promise<PickerPage | undefined> {
    const requestQuery = {
      page: String(query.page),
      limit: String(query.limit),
      search: query.search || undefined
    };
    const init = { init: { signal } };

    if (source.kind === 'template-library') {
      const result = await this.execute<ListAvailableTemplatesRequest>({
        requestFn: () => classroomio.course.template.available.$get({ query: requestQuery }, init),
        logContext: 'listing available templates'
      });

      return result as AvailableTemplateSuccess | undefined;
    }

    if (source.kind === 'cohort') {
      return this.execute<GetCohortAddableCoursesRequest>({
        requestFn: () =>
          classroomio.cohort[':cohortId']['available-courses'].$get(
            { param: { cohortId: source.cohortId }, query: requestQuery },
            init
          ),
        logContext: 'listing addable cohort courses'
      });
    }

    return this.execute<GetPathAddableCoursesRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['available-courses'].$get(
          { param: { pathId: source.pathId }, query: requestQuery },
          init
        ),
      logContext: 'listing addable learning path courses'
    });
  }
}
