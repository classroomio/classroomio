import { useQuery } from '@tanstack/react-query';

import { request } from '@/feature/common/api/request';
import { useApi } from '@/feature/common/components/api-provider';
import { useTeachScope } from '@/feature/teach/api/teach-scope';

import { adminKeys } from './admin-keys';

const ACTIVITY_DAYS = '7';

/** Student logins over the last seven days, counted per day of the week (Sunday first). */
export function useLoginActivityQuery() {
  const api = useApi();
  const { userId, orgId, enabled } = useTeachScope();

  return useQuery({
    queryKey: adminKeys.loginActivity(userId, orgId),
    queryFn: async () => {
      const query = { orgId: orgId ?? '', days: ACTIVITY_DAYS };

      return (await request(api.dash['login-activity'].$get({ query }))).data;
    },
    enabled
  });
}
