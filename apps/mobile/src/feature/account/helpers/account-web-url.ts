import { CLOUD_ROOT_DOMAIN, useOrgWebHost } from '@/feature/org/helpers/org-web-host';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';

/** The signed-in user's account page on the web: the admin app for staff, the org site for students. Null when self-hosted. */
export function useAccountWebUrl() {
  const { org, isStaff } = useActiveOrg();
  const orgHost = useOrgWebHost();
  if (!org || !orgHost) return null;

  if (isStaff) return org.siteName ? `https://app.${CLOUD_ROOT_DOMAIN}/org/${org.siteName}/settings` : null;

  return `https://${orgHost}/lms/settings`;
}
