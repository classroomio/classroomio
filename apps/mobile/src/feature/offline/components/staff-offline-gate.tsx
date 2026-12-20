import type { ReactNode } from 'react';

import { useIsOffline } from '@/feature/common/helpers/network-status';
import { StaffOfflineScreen } from '@/feature/offline/components/staff-offline-screen';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';

/** Shows the offline screen in place of a tab's content while a tutor or admin has no connection. */
export function StaffOfflineGate({ children }: { children: ReactNode }) {
  const offline = useIsOffline();
  const { role } = useActiveOrg();
  if (offline && role !== 'student') return <StaffOfflineScreen />;

  return children;
}
