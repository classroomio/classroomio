import { page } from '$app/state';
import { replaceState } from '$app/navigation';
import { resolve } from '$app/paths';
import { accountApi } from '$features/account/api/account.svelte';
import type { AccountOrg } from '$features/app/types';
import { mediaUploadManager } from '$features/media/api';
import { snackbar } from '$features/ui/snackbar/store';
import { t } from '$lib/utils/functions/translations';
import { setTheme } from '$lib/utils/functions/theme';
import {
  currentOrg,
  getOrgHandoffOrigin,
  getOrgPublicOrigin,
  getOrgPublicUrl,
  mergeAccountOrgFromServer
} from '$lib/utils/store/org';
import { STUDENT_HOME_ENTRY_PATH } from '@cio/utils/lms';
import { buildAddOrganizationPath, stripAddOrganizationParam } from './add-organization-utils';

const LAST_ORG_SITENAME_KEY = 'classroomio_org_sitename';

let handoffGeneration = 0;

export function invalidatePendingHandoff(): void {
  handoffGeneration += 1;
}

type OrgSiteDestination = Pick<AccountOrg, 'siteName' | 'customDomain' | 'isCustomDomainVerified'>;

function confirmLeavingUploads(): boolean {
  if (!mediaUploadManager.isUploading) {
    return true;
  }

  return window.confirm(t.get('media_manager.upload.switch_organization_confirm'));
}

function cancelUploads(): void {
  if (mediaUploadManager.isUploading) {
    mediaUploadManager.cancelAll();
  }
}

/**
 * Makes `org` the active admin org and reloads into its dashboard. Returns false when the user
 * keeps their in-progress uploads instead.
 */
export function switchToManagedOrg(org: AccountOrg): boolean {
  return enterManagedOrg(org, (siteName) => `/org/${siteName}`);
}

/**
 * Makes `primaryOrg` the active admin org and reloads into its dashboard with the create-organization
 * dialog requested. Returns false when the user keeps their in-progress uploads instead.
 */
export function switchToPrimaryOrgToAddOrganization(primaryOrg: AccountOrg): boolean {
  return enterManagedOrg(primaryOrg, buildAddOrganizationPath);
}

function enterManagedOrg(org: AccountOrg, pathFor: (siteName: string) => string): boolean {
  if (!org.siteName || !confirmLeavingUploads()) {
    return false;
  }

  invalidatePendingHandoff();
  cancelUploads();
  localStorage.setItem(LAST_ORG_SITENAME_KEY, org.siteName);
  currentOrg.set(mergeAccountOrgFromServer(org));
  setTheme(org.theme || 'blue');
  window.location.href = pathFor(org.siteName);

  return true;
}

/**
 * Removes the add-organization request from the address bar so a refresh doesn't reopen the dialog.
 * Falls back to `history.replaceState` while SvelteKit's router is not ready yet on a cold load.
 */
export function clearAddOrganizationParam(): void {
  if (typeof window === 'undefined') return;

  const nextPath = stripAddOrganizationParam(new URL(page.url));
  if (!nextPath) return;

  try {
    replaceState(resolve(nextPath, {}), page.state);
  } catch {
    window.history.replaceState(window.history.state, '', nextPath);
  }
}

/** Reloads into the dashboard of an academy that was just created, so the account's org list includes it. */
export function openCreatedOrganization(siteName: string): boolean {
  if (!confirmLeavingUploads()) {
    return false;
  }

  invalidatePendingHandoff();
  cancelUploads();
  localStorage.setItem(LAST_ORG_SITENAME_KEY, siteName);
  window.location.href = `/org/${siteName}`;

  return true;
}

/**
 * Opens the academy's student home on its own site. When that site is on another host, the user is
 * signed in there through a login-link handoff because sessions do not cross hosts.
 */
export async function openLearnerOrg(org: OrgSiteDestination): Promise<boolean> {
  if (!confirmLeavingUploads()) {
    return false;
  }

  invalidatePendingHandoff();
  const generation = handoffGeneration;

  const origin = getOrgPublicOrigin(org);
  if (!origin || origin === window.location.origin) {
    cancelUploads();
    window.location.href = getOrgPublicUrl(org, STUDENT_HOME_ENTRY_PATH);

    return true;
  }

  const handoffOrigin = getOrgHandoffOrigin(org);
  if (!handoffOrigin) {
    snackbar.error('snackbar.org_switcher.open_academy_failed');

    return false;
  }

  const token = await accountApi.createLoginLinkToken();
  if (!token) {
    snackbar.error('snackbar.org_switcher.open_academy_failed');

    return false;
  }

  if (generation !== handoffGeneration) {
    return false;
  }

  cancelUploads();
  const loginLinkUrl = new URL('/api/auth/login-link', handoffOrigin);
  loginLinkUrl.searchParams.set('token', token);
  loginLinkUrl.searchParams.set('redirect', STUDENT_HOME_ENTRY_PATH);
  window.location.href = loginLinkUrl.toString();

  return true;
}

/** Host of the org's public site, shown so users can tell where an org lives. */
export function getOrgSiteHost(org: OrgSiteDestination): string {
  const origin = getOrgPublicOrigin(org);
  if (!origin) {
    return '';
  }

  return new URL(origin).host;
}
