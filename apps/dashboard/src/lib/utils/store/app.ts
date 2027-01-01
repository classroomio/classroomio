import { currentOrg, currentOrgPath } from './org';
import { derived, writable } from 'svelte/store';

import { PUBLIC_IS_SELFHOSTED } from '$env/static/public';
import { ROLE } from '@cio/utils/constants';

export const globalStore = writable<{
  isDark: boolean;
  isOrgSite: boolean;
  orgSiteName: string;
}>({
  isDark: false,
  isOrgSite: false,
  orgSiteName: ''
});

export const isOrgStudent = derived(currentOrg, ($currentOrg) => {
  if ($currentOrg.roleId === 0) return null;

  return $currentOrg.roleId === ROLE.STUDENT;
});

/**
 * The goal of this store is to determine whether we should display the app in student or admin/teacher mode.
 * Cloud: orgSite is always student (a teacher on an org subdomain sees the student view).
 * Self-hosted: derived from isOrgStudent (role-based).
 */
export const isStudentExperience = derived([globalStore, isOrgStudent], ([$gs, $isStudent]) => {
  const isCloud = PUBLIC_IS_SELFHOSTED !== 'true';
  if (isCloud) return $gs.isOrgSite;

  return $isStudent ?? false;
});

/**
 * True when course lesson/exercise pages should render the learner UI
 * (locked notices, student empty states, no teacher authoring CTAs).
 * Cloud org-site visitors always get the learner view; on the app host
 * only org-role students do.
 */
export const isCourseLearnerView = derived(
  [isStudentExperience, isOrgStudent],
  ([$isStudentExperience, $isOrgStudent]) => {
    return $isStudentExperience || $isOrgStudent === true;
  }
);

/**
 * Staff-only course chrome: the workspace navigation and the publish state. A student on the app
 * host is a learner here even though the host is not an org site, so this follows the learner
 * view rather than the host, and stays off until the viewer's role is known.
 */
export const isCourseStaffView = derived(
  [isCourseLearnerView, isOrgStudent],
  ([$isLearnerView, $isOrgStudent]) => $isOrgStudent === false && !$isLearnerView
);

/**
 * Learner vs staff UI on `/paths/[publicId]`. Same rule as `isCourseLearnerView`:
 * org-site visitors and org students get the learner hub; everyone else the staff
 * workspace. Access itself is decided by the endpoint each mode calls.
 */
export const isPathLearnerView = isCourseLearnerView;

/**
 * The root path for navigation: '/lms' for students, '/org/{siteName}' for admin/teacher
 */
export const basePath = derived([isStudentExperience, currentOrgPath], ([$isStudent, $orgPath]) =>
  $isStudent ? '/lms' : $orgPath
);
