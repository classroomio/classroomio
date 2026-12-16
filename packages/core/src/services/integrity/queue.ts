import { enqueueIntegrityCheck } from '@cio/jobs';
import type { TIntegrityCheck } from '@cio/db/types';
import type { TIntegrityCheckTrigger } from '@cio/utils/validation/integrity';
import { getIntegrityExerciseSettings, getIntegrityOrgSettings, queueIntegrityCheck } from '@cio/db/queries/integrity';

import { getIntegrityEntitlement } from './entitlement';
import { resolveIntegrityExercisePolicy, resolveIntegrityOrgPolicy } from './policy';

export type TIntegrityCheckTarget = {
  orgId: string;
  courseId: string;
  exerciseId: string;
  submissionId: string;
};

/**
 * Queues a check of one submission and enqueues its dispatch. Callers decide whether the organization
 * may run it; this only records and schedules the run. With `onlyWhenIdle`, a check already queued or
 * processing is left alone and null is returned.
 */
export async function queueSubmissionIntegrityCheck(
  target: TIntegrityCheckTarget,
  trigger: TIntegrityCheckTrigger,
  requestedBy: string | null = null,
  options: { onlyWhenIdle?: boolean } = {}
): Promise<TIntegrityCheck | null> {
  const check = await queueIntegrityCheck({ ...target, trigger, requestedBy }, options);
  if (!check) return null;

  await enqueueIntegrityCheck({ checkId: check.id, organizationId: target.orgId });

  return check;
}

/**
 * Whether automatic checks run for the exercise: the organization is entitled, an engine is configured,
 * and Originality is on for the organization and the exercise.
 */
export async function isAutomaticIntegrityCheckOn(orgId: string, exerciseId: string): Promise<boolean> {
  const entitlement = await getIntegrityEntitlement(orgId);
  if (!entitlement.entitled || !entitlement.engineConfigured) return false;

  const [orgSettings, exerciseSettings] = await Promise.all([
    getIntegrityOrgSettings(orgId),
    getIntegrityExerciseSettings(exerciseId)
  ]);
  const orgPolicy = resolveIntegrityOrgPolicy(orgSettings);

  return resolveIntegrityExercisePolicy(orgPolicy, exerciseSettings).enabled;
}

/**
 * Queues the automatic check of a new submission when Originality is on for its exercise. Returns null
 * when no check runs.
 */
export async function queueAutomaticIntegrityCheck(target: TIntegrityCheckTarget): Promise<TIntegrityCheck | null> {
  const isOn = await isAutomaticIntegrityCheckOn(target.orgId, target.exerciseId);
  if (!isOn) return null;

  return queueSubmissionIntegrityCheck(target, 'submission');
}
