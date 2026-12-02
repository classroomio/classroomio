import type { ListSubmissionsForGradingSuccess } from '$features/course/utils/types';
import { classroomio } from '$lib/utils/services/api';
import { getApiHeaders } from '$lib/utils/services/api';
import { safeServerApi } from '$lib/utils/services/api/server';
import { cohortFilterQuery, getCohortFilter } from '$features/course/utils/cohort-filter';

export const load = async ({ params, cookies, url }) => {
  const courseId = params.id || '';

  if (!courseId) {
    return {
      courseId: '',
      sections: [],
      submissionIdData: {},
      gradingAccess: 'allowed' as const
    };
  }

  const result = await safeServerApi<ListSubmissionsForGradingSuccess>(() =>
    classroomio.course[':courseId'].submission['for-grading'].$get(
      {
        param: { courseId },
        query: cohortFilterQuery(getCohortFilter(url))
      },
      getApiHeaders(cookies)
    )
  );

  if (result.ok && result.body.data) {
    return {
      courseId,
      sections: result.body.data.sections || [],
      submissionIdData: result.body.data.submissionIdData || {},
      gradingAccess: 'allowed' as const
    };
  }

  if (!result.ok && result.status === 403) {
    return {
      courseId,
      sections: [],
      submissionIdData: {},
      gradingAccess: 'denied' as const
    };
  }

  return {
    courseId,
    sections: [],
    submissionIdData: {},
    gradingAccess: 'allowed' as const
  };
};
