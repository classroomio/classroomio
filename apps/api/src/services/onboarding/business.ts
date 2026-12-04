import { captureServerEvent } from '@cio/core/services/posthog';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { db } from '@cio/db/drizzle';
import { advanceOnboardingPhase, getOnboardingSessionForUpdate, updateOnboardingSession } from '@cio/db/queries';
import { updateProfile } from '@cio/db/queries/auth';
import type { TOnboardingSession, TProfile } from '@cio/db/types';
import { extractWebsiteBrand } from '@cio/core/services/onboarding/index';
import type {
  TOnboardingBusiness,
  TOnboardingBusinessDraft,
  TOnboardingFirstOutcome
} from '@cio/utils/validation/onboarding';
import { normalizeWebsiteUrl } from '@cio/utils/validation/onboarding';

import { getOnboardingState, phasesFrom, requireOnboardingSession } from './session';

const USE_CASE_BY_OUTCOME: Record<TOnboardingFirstOutcome, string> = {
  'onboard-customers': 'customer-training',
  'explain-product': 'customer-training',
  'increase-adoption': 'customer-training',
  'cut-tickets': 'customer-training'
};

/** The profile fields a business draft sets. A field left out is kept, and a `null` clears it, as in the session. */
export function profilePatchFromBusiness(business: TOnboardingBusinessDraft): Partial<TProfile> {
  const patch: Partial<TProfile> = {};
  const { firstOutcome } = business;

  if (firstOutcome !== undefined) patch.useCases = firstOutcome ? [USE_CASE_BY_OUTCOME[firstOutcome]] : [];
  if (business.jobRole !== undefined) patch.jobRole = business.jobRole;
  if (business.companySize !== undefined) patch.companySize = business.companySize;
  if (business.learningMethod !== undefined) patch.learningMethod = business.learningMethod;
  if (business.source !== undefined) patch.source = business.source;
  if (business.sourceOther !== undefined) patch.sourceOther = business.sourceOther;
  if (business.aiProvider !== undefined) patch.aiProvider = business.aiProvider;
  if (business.aiProviderOther !== undefined) patch.aiProviderOther = business.aiProviderOther;

  return patch;
}

function mergeBusiness(
  current: TOnboardingSession['business'],
  incoming: TOnboardingBusinessDraft
): TOnboardingBusinessDraft {
  const merged: TOnboardingBusinessDraft = { ...current };

  for (const [key, value] of Object.entries(incoming)) {
    if (value !== undefined) {
      (merged as Record<string, unknown>)[key] = value;
    }
  }

  return merged;
}

async function persistBusiness(profileId: string, incoming: TOnboardingBusinessDraft) {
  const profilePatch = profilePatchFromBusiness(incoming);

  await db.transaction(async (tx) => {
    const locked = await getOnboardingSessionForUpdate(profileId, tx);
    if (!locked) {
      throw new AppError('Onboarding session not found', ErrorCodes.ONBOARDING_SESSION_NOT_FOUND, 404);
    }

    const business = mergeBusiness(locked.business, incoming);
    const normalize = (value: unknown) => (typeof value === 'string' ? (normalizeWebsiteUrl(value) ?? value) : null);
    const websiteChanged =
      incoming.websiteUrl !== undefined && normalize(incoming.websiteUrl) !== normalize(locked.business.websiteUrl);

    await updateOnboardingSession(
      profileId,
      websiteChanged ? { business, brand: {} as TOnboardingSession['brand'] } : { business },
      tx
    );

    if (Object.keys(profilePatch).length > 0) {
      await updateProfile(profileId, profilePatch, tx);
    }
  });
}

/**
 * Saves answers while the user is still typing. Nothing here moves the session forward.
 */
export async function saveBusinessDraft(profileId: string, draft: TOnboardingBusinessDraft) {
  await requireOnboardingSession(profileId, phasesFrom('business'));

  await persistBusiness(profileId, draft);
}

async function refreshBrandInBackground(profileId: string, websiteUrl: string) {
  try {
    const brand = await extractWebsiteBrand(websiteUrl);
    const session = await requireOnboardingSession(profileId, phasesFrom('business'));
    const currentUrl =
      typeof session.business.websiteUrl === 'string'
        ? (normalizeWebsiteUrl(session.business.websiteUrl) ?? session.business.websiteUrl)
        : null;
    if (currentUrl !== websiteUrl || session.business.contextMode !== 'website') return;

    await updateOnboardingSession(profileId, { brand: { ...session.brand, ...brand } });
  } catch (error) {
    console.warn('onboarding.website_brand_failed', { profileId, error: String(error) });
  }
}

/**
 * Validates and stores the full set of business answers, then moves the session to the workspace step.
 */
export async function submitBusiness(profileId: string, business: TOnboardingBusiness) {
  await requireOnboardingSession(profileId, phasesFrom('business'));

  await persistBusiness(profileId, business);
  const advanced = await advanceOnboardingPhase(profileId, ['business'], 'workspace');

  if (advanced) {
    captureServerEvent({
      event: 'onboarding_business_submitted',
      distinctId: profileId,
      properties: {
        first_outcome: business.firstOutcome,
        context_mode: business.contextMode,
        company_size: business.companySize,
        job_role: business.jobRole
      }
    });
  }

  const state = await getOnboardingState(profileId);
  const hasBrand = Boolean(state.brand.productName || state.brand.siteTitle || state.brand.detectedColour);
  if (business.contextMode === 'website' && business.websiteUrl && !hasBrand) {
    void refreshBrandInBackground(profileId, business.websiteUrl);
  }

  return getOnboardingState(profileId);
}
