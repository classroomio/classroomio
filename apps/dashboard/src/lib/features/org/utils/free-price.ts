export interface FreePriceOrg {
  customization?: { catalog?: { hideFreePrice?: boolean } } | null;
}

export function isFreePriceHidden(org: FreePriceOrg | null | undefined): boolean {
  return org?.customization?.catalog?.hideFreePrice === true;
}

/**
 * Returns the label shown for free items, or an empty string when the academy hides the price of free items.
 */
export function resolveFreeLabel(org: FreePriceOrg | null | undefined, label: string): string {
  return isFreePriceHidden(org) ? '' : label;
}
