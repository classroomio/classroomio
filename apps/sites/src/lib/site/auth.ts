import type { LandingLearnerAccount, LandingNavAuthAction } from '@cio/ui/custom/org-landing-page/types';
import { STUDENT_HOME_ENTRY_PATH } from '@cio/utils/lms';

import { SITE_AUTH_LABELS } from './auth-labels';
import type { SessionResponse, SiteAuthStatus } from './types';

export interface AuthPresentation {
  authAction: LandingNavAuthAction;
  learnerAccount: LandingLearnerAccount | undefined;
}

interface AuthInput {
  status: SiteAuthStatus;
  session: SessionResponse;
  organizationId: string;
}

/**
 * The header's sign-in button and learner menu for the viewer's session. The server renders the loading state for
 * everyone, so the HTML is identical for every visitor and can be cached.
 */
export function buildAuthPresentation({ status, session, organizationId }: AuthInput): AuthPresentation {
  if (status === 'loading') return { authAction: { label: '', href: '#', loading: true }, learnerAccount: undefined };

  const user = session?.user;

  if (status === 'anonymous' || !user) {
    return { authAction: { label: SITE_AUTH_LABELS.signIn, href: '/login' }, learnerAccount: undefined };
  }

  const isMember = session?.orgRoles?.[organizationId] !== undefined;
  const items: LandingLearnerAccount['items'] = [
    ...(isMember
      ? ([
          { key: 'myCourses', label: SITE_AUTH_LABELS.myCourses, href: '/lms' },
          { key: 'myCertificates', label: SITE_AUTH_LABELS.myCertificates, href: '/lms/certificates' }
        ] as const)
      : []),
    { key: 'accountSettings', label: SITE_AUTH_LABELS.accountSettings, href: '/lms/settings' }
  ];

  return {
    authAction: isMember
      ? { label: SITE_AUTH_LABELS.continueLearning, href: STUDENT_HOME_ENTRY_PATH }
      : { label: SITE_AUTH_LABELS.joinAcademy, href: '/join-academy' },
    learnerAccount: {
      fullname: user.name ?? '',
      email: user.email ?? '',
      avatarUrl: user.image ?? undefined,
      items,
      note: isMember ? undefined : SITE_AUTH_LABELS.notEnrolled,
      logoutLabel: SITE_AUTH_LABELS.logOut,
      logoutHref: '/logout',
      themeLabel: SITE_AUTH_LABELS.theme,
      themeModeLabels: {
        light: SITE_AUTH_LABELS.themeLight,
        dark: SITE_AUTH_LABELS.themeDark,
        system: SITE_AUTH_LABELS.themeSystem
      },
      triggerLabel: SITE_AUTH_LABELS.accountMenu
    }
  };
}
