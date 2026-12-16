import {
  claimIntegrityExerciseRecheck,
  getIntegrityCheckBySubmissionId,
  getIntegrityExerciseSettings,
  getIntegrityOrgSettings,
  releaseIntegrityExerciseRecheck,
  updateIntegrityCheckReview,
  upsertIntegrityExerciseSettings,
  upsertIntegrityOrgSettings
} from '@cio/db/queries/integrity';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import { enqueueIntegrityExerciseRecheck } from '@cio/jobs';
import type {
  TIntegrityExerciseSettingsUpdate,
  TIntegrityOrgSettingsUpdate,
  TIntegrityReviewUpdate
} from '@cio/utils/validation/integrity';
import { assertIntegrityEntitled, getIntegrityEntitlement } from '@cio/core/services/integrity/entitlement';
import { resolveIntegrityExercisePolicy, resolveIntegrityOrgPolicy } from '@cio/core/services/integrity/policy';
import { queueSubmissionIntegrityCheck } from '@cio/core/services/integrity/queue';

import { AppError, ErrorCodes } from '@api/utils/errors';
import { requireCourseSubmission } from './report';

const EXERCISE_RECHECK_INTERVAL_MS = 5 * 60 * 1_000;

async function requireCourseOrgId(courseId: string): Promise<string> {
  const orgId = await getOrgIdByCourseId(courseId);
  if (!orgId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  return orgId;
}

/**
 * Asserts the organization may start checks now: entitled, an engine is configured and Originality is on.
 */
async function assertChecksCanRun(orgId: string): Promise<void> {
  const entitlement = await assertIntegrityEntitled(orgId);
  if (!entitlement.engineConfigured) {
    throw new AppError(
      'Originality checks are not configured on this instance',
      ErrorCodes.INTEGRITY_ENGINE_NOT_CONFIGURED,
      503
    );
  }

  const orgPolicy = resolveIntegrityOrgPolicy(await getIntegrityOrgSettings(orgId));
  if (!orgPolicy.enabled) {
    throw new AppError('Originality is turned off for this organization', ErrorCodes.INTEGRITY_DISABLED, 409);
  }
}

export async function getOrgOriginalitySettings(orgId: string) {
  const [settings, entitlement] = await Promise.all([getIntegrityOrgSettings(orgId), getIntegrityEntitlement(orgId)]);

  return { entitlement, settings: resolveIntegrityOrgPolicy(settings), updatedAt: settings?.updatedAt ?? null };
}

export async function updateOrgOriginalitySettings(
  orgId: string,
  values: TIntegrityOrgSettingsUpdate,
  actorProfileId: string
) {
  await assertIntegrityEntitled(orgId);
  await upsertIntegrityOrgSettings(orgId, values, actorProfileId);

  return getOrgOriginalitySettings(orgId);
}

export async function getExerciseOriginalitySettings(courseId: string, exerciseId: string) {
  const orgId = await requireCourseOrgId(courseId);
  const [orgSettings, exerciseSettings, entitlement] = await Promise.all([
    getIntegrityOrgSettings(orgId),
    getIntegrityExerciseSettings(exerciseId),
    getIntegrityEntitlement(orgId)
  ]);
  const orgPolicy = resolveIntegrityOrgPolicy(orgSettings);

  return {
    entitlement,
    overrides: {
      enabled: exerciseSettings?.enabled ?? null,
      studentVisibility: exerciseSettings?.studentVisibility ?? null,
      indexSubmissions: exerciseSettings?.indexSubmissions ?? null,
      referenceText: exerciseSettings?.referenceText ?? null,
      webSourcesEnabled: exerciseSettings?.webSourcesEnabled ?? null,
      processEvidenceEnabled: exerciseSettings?.processEvidenceEnabled ?? false
    },
    effective: resolveIntegrityExercisePolicy(orgPolicy, exerciseSettings),
    organization: {
      webSourcesEnabled: orgPolicy.enabled && orgPolicy.webSourcesEnabled,
      processEvidenceEnabled: orgPolicy.enabled && orgPolicy.processEvidenceEnabled
    }
  };
}

export async function updateExerciseOriginalitySettings(
  courseId: string,
  exerciseId: string,
  values: TIntegrityExerciseSettingsUpdate
) {
  const orgId = await requireCourseOrgId(courseId);
  await assertIntegrityEntitled(orgId);
  await upsertIntegrityExerciseSettings(exerciseId, values);

  return getExerciseOriginalitySettings(courseId, exerciseId);
}

/**
 * Queues a new check of one submission on a teacher's request.
 */
export async function recheckSubmissionOriginality(courseId: string, submissionId: string, actorProfileId: string) {
  const submission = await requireCourseSubmission(courseId, submissionId);
  const orgId = await requireCourseOrgId(courseId);
  await assertChecksCanRun(orgId);

  const check = await queueSubmissionIntegrityCheck(
    { orgId, courseId, exerciseId: submission.exerciseId, submissionId },
    'recheck',
    actorProfileId,
    { onlyWhenIdle: true }
  );
  if (!check) {
    throw new AppError('A check of this submission is already running', ErrorCodes.INTEGRITY_CHECK_IN_PROGRESS, 409);
  }

  return { checkId: check.id, status: check.status, trigger: check.trigger, queuedAt: check.queuedAt };
}

/**
 * Queues a recheck of every submission of an exercise, at most once every five minutes.
 */
export async function recheckExerciseOriginality(courseId: string, exerciseId: string, actorProfileId: string) {
  const orgId = await requireCourseOrgId(courseId);
  await assertChecksCanRun(orgId);

  const cutoffIso = new Date(Date.now() - EXERCISE_RECHECK_INTERVAL_MS).toISOString();
  const claimedAt = await claimIntegrityExerciseRecheck(exerciseId, cutoffIso);
  if (!claimedAt) {
    throw new AppError(
      'This exercise was rechecked less than five minutes ago',
      ErrorCodes.INTEGRITY_RECHECK_RATE_LIMITED,
      429
    );
  }

  try {
    await enqueueIntegrityExerciseRecheck({
      exerciseId,
      organizationId: orgId,
      trigger: 'recheck',
      requestedBy: actorProfileId,
      dueBy: null
    });
  } catch (error) {
    await releaseIntegrityExerciseRecheck(exerciseId, claimedAt);
    throw error;
  }

  return { exerciseId, queued: true };
}

/**
 * Records a teacher's review of a check. The review never changes the grade.
 */
export async function reviewSubmissionOriginality(
  courseId: string,
  submissionId: string,
  review: TIntegrityReviewUpdate,
  actorProfileId: string
) {
  await requireCourseSubmission(courseId, submissionId);
  const orgId = await requireCourseOrgId(courseId);
  await assertIntegrityEntitled(orgId);

  const check = await getIntegrityCheckBySubmissionId(submissionId);
  if (!check || check.orgId !== orgId) {
    throw new AppError('Originality check not found', ErrorCodes.INTEGRITY_CHECK_NOT_FOUND, 404);
  }

  const updated = await updateIntegrityCheckReview(check.id, {
    reviewStatus: review.reviewStatus,
    reviewNote: review.reviewNote ?? null,
    reviewedBy: actorProfileId
  });
  if (!updated) throw new AppError('Originality check not found', ErrorCodes.INTEGRITY_CHECK_NOT_FOUND, 404);

  return {
    checkId: updated.id,
    reviewStatus: updated.reviewStatus,
    reviewNote: updated.reviewNote,
    reviewedBy: updated.reviewedBy,
    reviewedAt: updated.reviewedAt
  };
}
