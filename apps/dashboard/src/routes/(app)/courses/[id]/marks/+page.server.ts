import { classroomio, getApiHeaders } from '$lib/utils/services/api';
import { safeServerApi } from '$lib/utils/services/api/server';
import type { MarksPageData } from '$features/course/utils/marks-utils';
import { cohortFilterQuery, getCohortFilter } from '$features/course/utils/cohort-filter';

export const load = async ({ params, cookies, url }) => {
  const courseId = params.id || '';
  if (!courseId) {
    return {
      courseId: '',
      marksData: null
    };
  }

  const result = await safeServerApi<{ success: true; data: MarksPageData }>(() =>
    classroomio.course[':courseId'].mark.gradebook.$get(
      { param: { courseId }, query: cohortFilterQuery(getCohortFilter(url)) },
      getApiHeaders(cookies, '')
    )
  );
  const marksData: MarksPageData | null = result.ok ? result.body.data : null;

  return {
    courseId,
    marksData
  };
};
