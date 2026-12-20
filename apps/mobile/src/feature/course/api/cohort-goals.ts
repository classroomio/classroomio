import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/feature/auth/components/auth-provider';
import { request } from '@/feature/common/api/request';
import { useApi } from '@/feature/common/components/api-provider';
import { snapshotQueryOptions } from '@/feature/common/helpers/query-snapshot';
import type { CohortGoalDeadline } from '@/feature/course/types/cohort-goal';
import { useActiveOrgId } from '@/feature/org/helpers/active-org-store';

export const cohortGoalsQueryKey = (userId: string | null, orgId: string | null) =>
  ['cohort-goals', userId, orgId] as const;

/** Open cohort goals with a due date in the active organization's cohorts the learner belongs to, soonest first. */
export function useCohortGoalsQuery(enabled = true) {
  const api = useApi();
  const { userId } = useAuth();
  const orgId = useActiveOrgId();

  return useQuery({
    ...snapshotQueryOptions(cohortGoalsQueryKey(userId, orgId), async (): Promise<CohortGoalDeadline[]> => {
      const [cohorts, goals] = await Promise.all([
        request(api.account.cohorts.$get()),
        request(api.cohort.my.goals.$get())
      ]);
      const cohortIds = new Set(cohorts.data.map((cohort) => cohort.id));

      return goals.data
        .filter((assignment) => cohortIds.has(assignment.cohortId) && !assignment.completedAt && assignment.dueDate)
        .map((assignment) => ({
          id: assignment.id,
          title: assignment.goal.title,
          cohortName: assignment.cohortName,
          dueDate: assignment.dueDate ?? '',
          courseIds: assignment.goal.courseIds
        }))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }),
    enabled: Boolean(userId && orgId) && enabled
  });
}
