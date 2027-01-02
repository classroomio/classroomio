import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import type { TLocale } from '@cio/db/types';
import type { KbSiteLandingLink } from '$features/kb/utils/types';

export type AccountResponse = InferResponseType<typeof classroomio.account.$get> | null;

export type AccountSuccess = Extract<InferResponseType<typeof classroomio.account.$get>, { success: true }>;

export type AccountOrg = AccountSuccess['organizations'][number];

export type PublicOrg = Pick<
  AccountOrg,
  | 'id'
  | 'name'
  | 'siteName'
  | 'avatarUrl'
  | 'favicon'
  | 'theme'
  | 'isRestricted'
  | 'landingpage'
  | 'customDomain'
  | 'isCustomDomainVerified'
  | 'disableSignup'
  | 'disableSignupMessage'
  | 'disableEmailPassword'
  | 'disableGoogleAuth'
> & {
  settings: {
    signup?: {
      inviteOnly?: boolean;
    };
    language?: {
      locale?: TLocale;
      enforced?: boolean;
    };
  };
  customization: {
    auth?: {
      backgroundImage?: string;
    };
    catalog?: {
      hideFreePrice?: boolean;
    };
  };
  plans: Array<Pick<AccountOrg['plans'][number], 'planName' | 'isActive'>>;
  hasStudentHome: boolean;
  /** The help site the academy header and footer link to, when anyone can read a page on it. */
  helpSite: KbSiteLandingLink | null;
};
