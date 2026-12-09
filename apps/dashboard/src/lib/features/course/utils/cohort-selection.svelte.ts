import { goto } from '$app/navigation';
import { page } from '$app/state';
import { fromStore } from 'svelte/store';
import { COURSE_DIRECT_COHORT_ID } from '@cio/utils/constants/course-cohort';
import { courseApi } from '$features/course/api';
import { isOrgStudent, isStudentExperience } from '$lib/utils/store/app';
import { getCohortFilter, getDefaultCohortId, isCohortFilteredPage, withCohortFilter } from './cohort-filter';

/**
 * Keeps one cohort selected on the course pages teachers filter, remembering the choice per course.
 * Call once while a component that outlives those pages initialises.
 */
export function keepOneCohortSelected() {
  const orgStudent = fromStore(isOrgStudent);
  const studentExperience = fromStore(isStudentExperience);
  const chosenByCourseId: Record<string, string> = {};

  $effect(() => {
    const courseId = courseApi.course?.id;
    const groups = courseApi.course?.enrollmentGroups ?? [];
    const defaultCohortId = getDefaultCohortId(groups);
    if (orgStudent.current !== false || studentExperience.current) return;
    if (!courseId || !defaultCohortId || !isCohortFilteredPage(page.url.pathname, courseId)) return;

    const selectableIds = groups.map((group) => group.cohortId ?? COURSE_DIRECT_COHORT_ID);
    const current = getCohortFilter(page.url);
    if (current && selectableIds.includes(current)) {
      chosenByCourseId[courseId] = current;
      return;
    }

    const chosen = chosenByCourseId[courseId];
    const nextCohortId = chosen && selectableIds.includes(chosen) ? chosen : defaultCohortId;

    void goto(withCohortFilter(page.url, nextCohortId), { replaceState: true, keepFocus: true, noScroll: true });
  });
}
