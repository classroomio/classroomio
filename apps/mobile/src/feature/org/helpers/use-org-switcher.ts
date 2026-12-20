import { createContext, use } from 'react';

import type { AccountOrganization } from '@/feature/account/types/account';

export type OrgSwitcher = {
  /** True when the account belongs to more than one organization. */
  canSwitch: boolean;
  /** Opens the organization sheet; does nothing when `canSwitch` is false. */
  open: () => void;
  /** Makes `org` the active organization and returns to Home; does nothing for the active one. */
  switchTo: (org: AccountOrganization) => void;
};

export const OrgSwitcherContext = createContext<OrgSwitcher | null>(null);

/** Switches the active organization, from the bottom sheet or directly. Use inside `OrgSwitcherProvider`. */
export function useOrgSwitcher() {
  const switcher = use(OrgSwitcherContext);
  if (!switcher) throw new Error('useOrgSwitcher must be used inside OrgSwitcherProvider');

  return switcher;
}
