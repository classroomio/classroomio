import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertEmailVerified } from './email-verification';
import { isOnboardingAiAvailable } from '@cio/core/services/onboarding/index';
import {
  createOnboardingSession,
  getLatestStarterJob,
  getOnboardingSession,
  getOrganizationByProfileId,
  getOrganizationById,
  isUserOrgAdmin
} from '@cio/db/queries';
import { syncProfileEmailVerificationFromAuthUser } from '@cio/db/queries/auth';
import { getCourseBuildJobById } from '@cio/db/queries/course-build';
import type { TOnboardingSession, TOnboardingStarterJob } from '@cio/db/types';
import { ROLE } from '@cio/utils/constants';
import { COURSE_BUILD_PREPARING_MAX_MS } from '@cio/utils/constants/course-build';
import {
  ONBOARDING_PHASES,
  SAMPLE_PREPARING_MS,
  STARTER_JOB_CONTINUE_AFTER_MS,
  type TOnboardingPhase,
  type TOnboardingScreen
} from '@cio/utils/constants/onboarding';
import type { TOnboardingBrand, TOnboardingBusiness, TOnboardingStart } from '@cio/utils/validation/onboarding';

/**
 * Phases from `phase` up to, but not including, `complete`. Use for steps that stay editable while the user
 * moves back and forth.
 */
export function phasesFrom(phase: TOnboardingPhase): TOnboardingPhase[] {
  const startIndex = ONBOARDING_PHASES.indexOf(phase);

  return ONBOARDING_PHASES.slice(startIndex).filter((value) => value !== 'complete');
}

/**
 * Returns the caller's onboarding session. Throws ONBOARDING_SESSION_NOT_FOUND (404) when there is none,
 * ONBOARDING_PHASE_MISMATCH (409) when the session is not in one of `allowed`, and ORG_TEAM_NOT_AUTHORIZED (403) when
 * the caller no longer administers the session's organization.
 */
export async function requireOnboardingSession(
  profileId: string,
  allowed: readonly TOnboardingPhase[]
): Promise<TOnboardingSession> {
  const session = await getOnboardingSession(profileId);
  if (!session) {
    throw new AppError('Onboarding session not found', ErrorCodes.ONBOARDING_SESSION_NOT_FOUND, 404);
  }

  if (!allowed.includes(session.phase)) {
    throw new AppError('This onboarding step is not available', ErrorCodes.ONBOARDING_PHASE_MISMATCH, 409);
  }

  if (!(await administersSessionOrganization(session, profileId))) {
    throw new AppError('You no longer manage this workspace', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403);
  }

  return session;
}

async function profileManagesOrganization(profileId: string): Promise<boolean> {
  const organizations = await getOrganizationByProfileId(profileId);

  return organizations.some((entry) => entry.roleId === ROLE.ADMIN || entry.roleId === ROLE.TUTOR);
}

function isStarterJobActiveWithinContinueWindow(job: TOnboardingStarterJob | null): boolean {
  if (!job) return false;

  if (job.mode === 'sample') return Date.now() - new Date(job.createdAt).getTime() < SAMPLE_PREPARING_MS;
  if (job.status !== 'PENDING' && job.status !== 'RUNNING') return false;

  return Date.now() - new Date(job.startedAt ?? job.createdAt).getTime() < STARTER_JOB_CONTINUE_AFTER_MS;
}

const PREPARING_BUILD_STAGES: readonly string[] = ['queued', 'discover', 'read', 'understand', 'plan'];

type PreparingBuild = { status: string; stage: string; createdAt: string; startedAt?: string | null };

/**
 * Whether a website build is still reading the site and planning its courses, which is what the preparing screen waits
 * for, and has been at it for less than `COURSE_BUILD_PREPARING_MAX_MS`.
 */
function isBuildPreparing(build: PreparingBuild | null): boolean {
  if (!build || (build.status !== 'PENDING' && build.status !== 'RUNNING')) return false;
  if (!PREPARING_BUILD_STAGES.includes(build.stage)) return false;

  return Date.now() - new Date(build.startedAt ?? build.createdAt).getTime() < COURSE_BUILD_PREPARING_MAX_MS;
}

/**
 * The screen the session belongs on. Preparing shows while the starter job runs within its continue window, or while
 * the course build it started is still reading and planning, for at most `COURSE_BUILD_PREPARING_MAX_MS`.
 */
export function deriveScreen(params: {
  phase: TOnboardingPhase;
  job: TOnboardingStarterJob | null;
  build?: PreparingBuild | null;
}): TOnboardingScreen {
  const { phase, job, build = null } = params;

  if (phase === 'workspace') return 'business';
  if (phase === 'customise' && (isStarterJobActiveWithinContinueWindow(job) || isBuildPreparing(build))) {
    return 'preparing';
  }

  return phase;
}

/** Whether the profile still administers the session's organization, or the session has none yet. */
async function administersSessionOrganization(session: TOnboardingSession, profileId: string): Promise<boolean> {
  if (!session.organizationId) return true;

  return isUserOrgAdmin(session.organizationId, profileId);
}

/**
 * Everything the dashboard needs to render any onboarding step and to resume after a refresh.
 * A profile that already manages an organization and has no session is reported as `complete`, so existing
 * accounts never enter the guided flow. So is a creator who no longer administers the session's organization, since
 * every remaining step requires that.
 */
export async function getOnboardingState(profileId: string) {
  const profile = await syncProfileEmailVerificationFromAuthUser(profileId);
  if (!profile) {
    throw new AppError('Profile not found', ErrorCodes.PROFILE_NOT_FOUND, 404);
  }

  const session = await getOnboardingSession(profileId);
  const isEmailVerified = Boolean(profile.isEmailVerified);
  const aiAvailable = isOnboardingAiAvailable();

  const capabilities = { ai: aiAvailable, websiteAnalysis: aiAvailable, documentUpload: aiAvailable };

  if (!session) {
    const managesOrganization = await profileManagesOrganization(profileId);
    const screen: TOnboardingScreen = managesOrganization ? 'complete' : 'business';

    return {
      screen,
      phase: null as TOnboardingPhase | null,
      isEmailVerified,
      email: profile.email ?? '',
      fullname: profile.fullname,
      locale: profile.locale ?? 'en',
      business: {} as TOnboardingBusiness,
      brand: {} as TOnboardingBrand,
      organization: null,
      starterJobId: null as string | null,
      tour: { status: 'pending' as const, completedStepIds: [] as string[] },
      completedVia: null,
      hasSession: false,
      capabilities
    };
  }

  const organization = session.organizationId ? await getOrganizationById(session.organizationId) : null;
  const job = organization ? await getLatestStarterJob(organization.id) : null;
  const build = job?.courseBuildJobId ? await getCourseBuildJobById(job.courseBuildJobId) : null;
  const landingTheme = (organization?.landingpage as { theme?: string } | null)?.theme ?? null;
  const isAdministrator = await administersSessionOrganization(session, profileId);
  const screen: TOnboardingScreen = isAdministrator ? deriveScreen({ phase: session.phase, job, build }) : 'complete';

  return {
    screen,
    phase: session.phase as TOnboardingPhase | null,
    isEmailVerified,
    email: profile.email ?? '',
    fullname: profile.fullname,
    locale: profile.locale ?? 'en',
    business: session.business,
    brand: session.brand,
    organization: organization
      ? {
          id: organization.id,
          name: organization.name,
          siteName: organization.siteName ?? '',
          avatarUrl: organization.avatarUrl,
          theme: organization.theme ?? 'blue',
          landingTheme
        }
      : null,
    starterJobId: job?.id ?? null,
    tour: {
      status: session.tour.status ?? ('pending' as const),
      completedStepIds: session.tour.completedStepIds ?? []
    },
    completedVia: session.completedVia,
    hasSession: true,
    capabilities
  };
}

/**
 * Creates the onboarding session for a new account. Idempotent. Throws EMAIL_NOT_VERIFIED (403) until the email is
 * verified, and ONBOARDING_NOT_AVAILABLE (409) for an account that already manages an organization.
 */
export async function startOnboarding(profileId: string, input: TOnboardingStart) {
  await assertEmailVerified(profileId);

  const existing = await getOnboardingSession(profileId);
  if (existing) return getOnboardingState(profileId);

  if (await profileManagesOrganization(profileId)) {
    throw new AppError('Onboarding is only available for new accounts', ErrorCodes.ONBOARDING_NOT_AVAILABLE, 409);
  }

  await createOnboardingSession({
    profileId,
    termsAcceptedAt: input.termsAccepted ? new Date().toISOString() : null
  });

  return getOnboardingState(profileId);
}
