import type { AccountOrg } from '$features/app/types';
import { ErrorCodes } from '@cio/utils/constants';
import { hasErrorCode, type NormalizedApiError } from '$lib/utils/services/api/errors';

export const ADD_ORGANIZATION_PARAM = 'addOrganization';

/** The managed primary org of the account `currentOrg` belongs to, or null when `currentOrg` is primary or its parent is not managed by the user. */
export function findPrimaryManagedOrg(
  currentOrg: Pick<AccountOrg, 'parentOrganizationId'>,
  managedOrgs: AccountOrg[]
): AccountOrg | null {
  if (!currentOrg.parentOrganizationId) return null;

  return managedOrgs.find((org) => org.id === currentOrg.parentOrganizationId) ?? null;
}

/** Name of the primary org billing is managed by, or an empty string when `currentOrg` is primary or its parent is not managed by the user. */
export function getPrimaryOrgName(
  currentOrg: Pick<AccountOrg, 'parentOrganizationId'>,
  managedOrgs: AccountOrg[]
): string {
  return findPrimaryManagedOrg(currentOrg, managedOrgs)?.name ?? '';
}

export function buildAddOrganizationPath(siteName: string): string {
  return `/org/${siteName}?${ADD_ORGANIZATION_PARAM}=true`;
}

export function hasAddOrganizationRequest(searchParams: URLSearchParams): boolean {
  return searchParams.get(ADD_ORGANIZATION_PARAM) === 'true';
}

/** Path and query of `url` without the add-organization param, or null when the param is absent. */
export function stripAddOrganizationParam(url: URL): string | null {
  if (!url.searchParams.has(ADD_ORGANIZATION_PARAM)) return null;

  const nextUrl = new URL(url);
  nextUrl.searchParams.delete(ADD_ORGANIZATION_PARAM);

  return `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
}

/** Snackbar message for a failed account organizations request. */
export function getListOrganizationsErrorMessage(error: NormalizedApiError | null): string {
  if (!error) return 'snackbar.something';

  if (hasErrorCode(error, ErrorCodes.NOT_PRIMARY_ORGANIZATION)) {
    return 'snackbar.account.not_primary_organization';
  }

  return error.message || 'snackbar.something';
}
