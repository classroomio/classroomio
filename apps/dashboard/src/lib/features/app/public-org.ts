import type { AccountOrg, PublicOrg } from './types';

type OrganizationCustomization = AccountOrg['customization'] & {
  auth?: {
    backgroundImage?: string;
  };
  catalog?: {
    hideFreePrice?: boolean;
  };
};

/**
 * Keep the organization data serialized into public page loads intentionally small.
 * Account-only configuration, billing identifiers, and internal timestamps must not
 * cross the server-to-browser boundary for an organization site.
 */
export function toPublicOrg(org: AccountOrg): PublicOrg {
  const customization = org.customization as OrganizationCustomization;
  const signupSettings = org.settings?.signup;
  const languageSettings = org.settings?.language;
  const authBackgroundImage = customization.auth?.backgroundImage;
  const hideFreePrice = customization.catalog?.hideFreePrice === true;

  return {
    id: org.id,
    name: org.name,
    siteName: org.siteName,
    avatarUrl: org.avatarUrl,
    favicon: org.favicon,
    theme: org.theme,
    isRestricted: org.isRestricted,
    studentLockAt: org.studentLockAt,
    landingpage: org.landingpage,
    customDomain: org.customDomain,
    isCustomDomainVerified: org.isCustomDomainVerified,
    disableSignup: org.disableSignup,
    disableSignupMessage: org.disableSignupMessage,
    disableEmailPassword: org.disableEmailPassword,
    disableGoogleAuth: org.disableGoogleAuth,
    settings: {
      ...(signupSettings ? { signup: { inviteOnly: signupSettings.inviteOnly } } : {}),
      ...(languageSettings ? { language: languageSettings } : {})
    },
    customization: {
      ...(authBackgroundImage ? { auth: { backgroundImage: authBackgroundImage } } : {}),
      ...(hideFreePrice ? { catalog: { hideFreePrice } } : {})
    },
    plans: org.plans.map((plan) => ({
      planName: plan.planName,
      isActive: plan.isActive
    })),
    hasStudentHome: !!(org.studentHomePath || org.studentHomeCourseId)
  };
}
