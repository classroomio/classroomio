import { COURSE_DIRECT_COHORT_ID } from '@cio/utils/constants/course-cohort';
import { ROLE } from '@cio/utils/constants';

import type { Course } from './types';

export const COHORT_FILTER_PARAM = 'cohortId';

export type CourseEnrollmentGroup = NonNullable<Course['enrollmentGroups']>[number];

export type CohortFilterStatus = 'open' | 'upcoming' | 'closed';

export type CohortFilterOption = {
  value: string;
  cohortId: string | null;
  name: string | null;
  studentCount: number;
  status: CohortFilterStatus;
};

/** Course pages whose lists follow the cohort filter, as the path segment after `/courses/:id`. */
const FILTERED_COURSE_PAGES = ['', 'people', 'submissions', 'marks', 'attendance'];

export function getCohortFilter(url: URL): string | undefined {
  return url.searchParams.get(COHORT_FILTER_PARAM) || undefined;
}

/** The query object a list request sends for the current cohort filter. */
export function cohortFilterQuery(cohortId: string | undefined): { cohortId?: string } {
  return cohortId ? { cohortId } : {};
}

export function withCohortFilter(url: URL, cohortId: string | undefined): string {
  const next = new URL(url);
  next.searchParams.delete('page');

  if (cohortId) {
    next.searchParams.set(COHORT_FILTER_PARAM, cohortId);
  } else {
    next.searchParams.delete(COHORT_FILTER_PARAM);
  }

  return `${next.pathname}${next.search}`;
}

export function isCohortFilteredPage(pathname: string, courseId: string): boolean {
  const prefix = `/courses/${courseId}`;
  if (!pathname.startsWith(prefix)) return false;

  const segment = pathname.slice(prefix.length).replace(/^\//, '').split('/')[0] ?? '';

  return FILTERED_COURSE_PAGES.includes(segment);
}

export function getCohortFilterStatus(group: CourseEnrollmentGroup, now = new Date()): CohortFilterStatus {
  if (!group.cohortId) return 'open';
  if (group.cohortStatus !== 'ACTIVE') return 'closed';
  if (group.startsAt && new Date(group.startsAt) > now) return 'upcoming';
  if (group.endsAt && new Date(group.endsAt) <= now) return 'closed';

  return 'open';
}

/** Direct first, then each linked cohort, each with its student count. */
export function buildCohortFilterOptions(
  groups: CourseEnrollmentGroup[],
  members: { groupId: string; roleId: number | bigint | string }[]
): CohortFilterOption[] {
  const studentsByGroup = new Map<string, number>();
  for (const member of members) {
    if (Number(member.roleId) !== ROLE.STUDENT) continue;

    studentsByGroup.set(member.groupId, (studentsByGroup.get(member.groupId) ?? 0) + 1);
  }

  return groups.map((group) => ({
    value: group.cohortId ?? COURSE_DIRECT_COHORT_ID,
    cohortId: group.cohortId,
    name: group.cohortName,
    studentCount: studentsByGroup.get(group.groupId) ?? 0,
    status: getCohortFilterStatus(group)
  }));
}

/** The cohort a course page opens on: the newest one still open to students, otherwise the newest one. */
export function getDefaultCohortId(groups: CourseEnrollmentGroup[]): string | undefined {
  const cohortGroups = groups.filter((group) => group.cohortId);
  const openGroups = cohortGroups.filter((group) => getCohortFilterStatus(group) === 'open');
  const defaultGroup = openGroups.at(-1) ?? cohortGroups.at(-1);

  return defaultGroup?.cohortId ?? undefined;
}

/** The enrollment group the cohort filter selects, or null for every group. */
export function getCohortFilterGroupId(cohortId: string | undefined, groups: CourseEnrollmentGroup[]): string | null {
  if (!cohortId) return null;

  const group =
    cohortId === COURSE_DIRECT_COHORT_ID
      ? groups.find((candidate) => !candidate.cohortId)
      : groups.find((candidate) => candidate.cohortId === cohortId);

  return group?.groupId ?? null;
}
