import { PUBLIC_IS_SELFHOSTED } from '$env/static/public';
import { isOrgManagerRole } from '$lib/utils/store/org';
import type { AccountOrg } from '$features/app/types';
import type { AppOrgParams } from '../resolve-app-org-params';

interface PickCurrentOrgInput {
  organizations: AccountOrg[];
  params?: AppOrgParams;
  urlResolvedOrg: AccountOrg;
  lastOrgSiteName: string | null;
}

/**
 * Chooses the active org for an account. On an org site the host decides the tenant,
 * so this returns undefined rather than another membership when the host's org is unresolved.
 */
export function pickCurrentOrg({
  organizations,
  params,
  urlResolvedOrg,
  lastOrgSiteName
}: PickCurrentOrgInput): AccountOrg | undefined {
  if (params?.orgSiteName) {
    const membership = organizations.find((org) => org.siteName === params.orgSiteName);
    if (membership) {
      return membership;
    }
  }

  if (params?.isOrgSite) {
    if (PUBLIC_IS_SELFHOSTED === 'true') {
      const managedOrganizations = organizations.filter((org) => isOrgManagerRole(org.roleId));
      const accountOrganization = managedOrganizations[0] ?? organizations[0];
      if (accountOrganization) {
        return accountOrganization;
      }
    }

    if (params.orgSiteName && urlResolvedOrg.siteName === params.orgSiteName && urlResolvedOrg.id) {
      return urlResolvedOrg;
    }

    if (params.orgId && urlResolvedOrg.id === params.orgId) {
      return urlResolvedOrg;
    }

    return undefined;
  }

  if (!organizations.length) {
    return undefined;
  }

  const managedOrganizations = organizations.filter((org) => isOrgManagerRole(org.roleId));

  return (
    managedOrganizations.find((org) => org.siteName === lastOrgSiteName) ?? managedOrganizations[0] ?? organizations[0]
  );
}
