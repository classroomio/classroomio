import { captureServerEvent } from '@cio/core/services/posthog';
import { completeOnboardingSession, getLatestStarterJob, recordOnboardingTourProgress } from '@cio/db/queries';
import type { TOnboardingComplete, TOnboardingTourUpdate } from '@cio/utils/validation/onboarding';

import { getOnboardingState, requireOnboardingSession } from './session';

/**
 * Finishes onboarding. Customise is the last step, so this runs right after it. Repeating it is a no-op. The
 * completion writes only while the session is still on the last step, so a repeated completion cannot erase a tour
 * step recorded in the meantime; the loser returns the current state without an event.
 */
export async function completeOnboarding(profileId: string, input: TOnboardingComplete) {
  const session = await requireOnboardingSession(profileId, ['customise', 'complete']);
  if (session.phase === 'complete') return getOnboardingState(profileId);

  const completedAt = new Date();
  const tourStatus = input.via === 'skip_to_academy' ? 'dismissed' : 'pending';

  const completed = await completeOnboardingSession(profileId, {
    phase: 'complete',
    completedAt: completedAt.toISOString(),
    completedVia: input.via,
    tour: { status: tourStatus, completedStepIds: [] }
  });
  if (!completed) return getOnboardingState(profileId);

  let starterMode: string | null = null;
  try {
    starterMode = session.organizationId ? ((await getLatestStarterJob(session.organizationId))?.mode ?? null) : null;
  } catch (error) {
    console.warn('onboarding.starter_lookup_failed', { profileId, error: String(error) });
  }
  const durationMs = completedAt.getTime() - new Date(session.createdAt).getTime();

  captureServerEvent({
    event: 'onboarding_completed',
    distinctId: profileId,
    orgId: session.organizationId ?? undefined,
    properties: { via: input.via, duration_ms: durationMs, starter_mode: starterMode }
  });

  return getOnboardingState(profileId);
}

/**
 * Records tour progress. Never moves the onboarding phase.
 */
export async function updateOnboardingTour(profileId: string, update: TOnboardingTourUpdate) {
  await requireOnboardingSession(profileId, ['complete']);

  const tour = await recordOnboardingTourProgress(profileId, update);
  const status = tour?.status ?? 'pending';
  const completedStepIds = tour?.completedStepIds ?? [];

  return { status, completedStepIds };
}
