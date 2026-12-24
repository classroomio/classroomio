import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  calcCourseProgressPercent,
  isBeforeOrEqualDeadline,
  scheduleCertificationCompletionWork
} from '@api/utils/course-completion';
import { REQUIRED_COURSE_COMPLETION_PERCENT } from '@cio/utils/functions/course-progression';
import { getActivitiesByCourseId, getActivityCompletionsByProfile } from '@cio/db/queries/activity/activity';
import { getComplianceCycleStartIso } from '@cio/db/queries/course/compliance';
import { db } from '@cio/db/drizzle';
import {
  getCourseById,
  getCourseCertificationRow,
  getCourseProgress as getCourseProgressQuery,
  type TCourseCertificationRow
} from '@cio/db/queries/course/course';
import { claimMemberCertificateEarned, claimMemberCompleted } from '@cio/db/queries/course/people';
import { captureServerEvent } from '@cio/core/services/posthog';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { emitWebhookEvent } from '@cio/core/services/webhook/emit';
import { invalidateOrgStats } from '@cio/core/utils/redis/org-stats-cache';
import { trackServerEvent, SERVER_EVENTS } from '@cio/tracking';
import { assertCertificatesEnabled, orgHasCertificatesEnabled } from '@api/services/course/certificate-plan';
import { formatCertificateId } from '@cio/utils/functions';
import { resolveCertificateDesign } from '@api/utils/certificate';
import type { TWebhookEventInput } from '@cio/utils/validation/webhook';
import { formatVerifyCode } from '@cio/utils/certificate/verify-code';
import { resolveCertificateStatus } from '@cio/utils/certificate/certificate-status';
import { getLatestCertificateByCourseProfile } from '@cio/db/queries/certificate/certificate';
import { pathCertificatesReplaceCourseCertificate } from '@cio/db/queries/learning-path';
import {
  computeStandardCertificateExpiresAt,
  ensureCertificateIssue
} from '@api/services/certificate/ensure-certificate';

export type CertificationBlocker = {
  code: 'CERT_PROGRESS' | 'CERT_DEADLINE_PASSED' | 'CERT_NO_CONTENT';
  params?: Record<string, string | number>;
};

export type CourseCompletionEvaluation = {
  progressPercent: number;
  hasCompletedAllContent: boolean;
  eligibleForCertificate: boolean;
  certificateEarnedAt: string | null;
  certificateStatus: 'valid' | 'expired' | 'revoked' | null;
  blockers: CertificationBlocker[];
};

async function buildCertificationEvaluation(
  courseId: string,
  profileId: string,
  courseRow: TCourseCertificationRow,
  progressArg?: Awaited<ReturnType<typeof getCourseProgressQuery>>
): Promise<CourseCompletionEvaluation> {
  const progress = progressArg ?? (await getCourseProgressQuery(courseId, profileId));
  const certificate = courseRow.certificate ?? {};
  const latestIssue = await getLatestCertificateByCourseProfile(courseId, profileId);
  const certificateStatus = latestIssue
    ? resolveCertificateStatus({ revokedAt: latestIssue.revokedAt, expiresAt: latestIssue.expiresAt })
    : null;

  const activities = await getActivitiesByCourseId(courseId);
  const completedSinceIso =
    courseRow.type === 'COMPLIANCE' ? await getComplianceCycleStartIso(courseId, profileId) : null;
  const completedActivityIds =
    activities.length > 0
      ? await getActivityCompletionsByProfile(
          activities.map((activity) => activity.id),
          profileId,
          db,
          completedSinceIso
        )
      : [];
  const activitiesCount = activities.length;
  const activitiesCompleted = completedActivityIds.length;

  const progressPercent = calcCourseProgressPercent({
    lessonsCompleted: progress.lessonsCompleted,
    totalLessons: progress.lessonsCount,
    exercisesCompleted: progress.exercisesCompleted,
    exercisesCount: progress.exercisesCount,
    activitiesCompleted,
    activitiesCount
  });

  const now = new Date();
  const totalContentCount = progress.lessonsCount + progress.exercisesCount + activitiesCount;
  const completedContentCount = progress.lessonsCompleted + progress.exercisesCompleted + activitiesCompleted;
  const hasContent = totalContentCount > 0;
  const hasCompletedAllContent = hasContent && completedContentCount >= totalContentCount;
  const withinDeadline = isBeforeOrEqualDeadline(certificate.deadline, now);

  const blockers: CertificationBlocker[] = [];

  if (!withinDeadline) {
    blockers.push({ code: 'CERT_DEADLINE_PASSED' });
  }
  if (!hasCompletedAllContent) {
    blockers.push({
      code: 'CERT_PROGRESS',
      params: { current: progressPercent, required: REQUIRED_COURSE_COMPLETION_PERCENT }
    });
  }
  if (!hasContent) {
    blockers.push({ code: 'CERT_NO_CONTENT' });
  }

  const meetsRequirements = !!progress.groupMemberId && hasCompletedAllContent && withinDeadline;
  const replacedByPath = meetsRequirements
    ? await pathCertificatesReplaceCourseCertificate(courseId, profileId)
    : false;
  const eligibleForCertificate = meetsRequirements && !replacedByPath;

  return {
    progressPercent,
    hasCompletedAllContent,
    eligibleForCertificate,
    certificateEarnedAt: progress.certificateEarnedAt,
    certificateStatus,
    blockers
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function daysBetween(start: string | null, end: string): number | null {
  if (!start) return null;

  return Math.max(0, Math.floor((new Date(end).getTime() - new Date(start).getTime()) / DAY_MS));
}

/**
 * Builds the `certificate` of a `course.certificate.issued` event. Without a stored certificate record the
 * `id`, verification code and cycle are null, and the printed id is the one the PDF shows.
 */
export function buildCertificateWebhookInput(params: {
  courseRow: TCourseCertificationRow;
  profileId: string;
  issuedAt: string;
  stored?: {
    id: string | null;
    cycleNumber: number;
    expiresAt: string | null;
    status: string;
    verifyCode: string | null;
  } | null;
}): TWebhookEventInput<'course.certificate.issued'>['certificate'] {
  const { courseRow, profileId, issuedAt, stored } = params;
  const design = resolveCertificateDesign(courseRow.certificate);
  const displayId = formatCertificateId(design.idFormat, profileId, new Date(issuedAt));

  return {
    id: stored?.id ?? null,
    displayId,
    issuedAt,
    expiresAt: stored?.expiresAt ?? null,
    cycleNumber: stored?.cycleNumber ?? null,
    status: stored?.status ?? 'valid',
    verifyCode: stored?.verifyCode ? formatVerifyCode(stored.verifyCode) : null
  };
}

/**
 * Evaluates certification eligibility. On first completion of all content,
 * records `completedAt` on any plan. A learner eligible for the certificate
 * earns it once the org plan includes certificates, which persists
 * `certificateEarnedAt` and fires the completion email (non-blocking).
 * `isNewCompletion` is true only for the call that earned the certificate.
 * `completedAt` is the recorded course completion, null until first recorded.
 */
export async function evaluateCourseCertification(
  courseId: string,
  profileId: string
): Promise<CourseCompletionEvaluation & { completedAt: string | null; isNewCompletion: boolean }> {
  const [progress, courseRow] = await Promise.all([
    getCourseProgressQuery(courseId, profileId),
    getCourseCertificationRow(courseId)
  ]);

  if (!courseRow) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const evaluation = await buildCertificationEvaluation(courseId, profileId, courseRow, progress);

  let certificateEarnedAt = evaluation.certificateEarnedAt;
  let completedAt = progress.completedAt;
  let isNewCompletion = false;

  if (!evaluation.hasCompletedAllContent || !progress.groupMemberId) {
    return { ...evaluation, certificateEarnedAt, completedAt, isNewCompletion };
  }

  const groupMemberId = progress.groupMemberId;
  const completionEventData = { profileId, memberId: groupMemberId };

  if (!completedAt) {
    const claimedAt = new Date().toISOString();
    const didClaimCompletion = await claimMemberCompleted(groupMemberId, claimedAt);
    completedAt = claimedAt;

    if (didClaimCompletion) {
      const daysToComplete = daysBetween(progress.enrolledAt, claimedAt);

      captureServerEvent({
        event: 'course_completed',
        distinctId: profileId,
        orgId: courseRow.orgId,
        properties: {
          course_id: courseId,
          course_type: courseRow.type,
          days_to_complete: daysToComplete
        }
      });

      await invalidateOrgStats(courseRow.orgId);

      if (courseRow.type !== 'COMPLIANCE') {
        await emitWebhookEvent(courseRow.orgId, 'course.completed', {
          courseId,
          ...completionEventData,
          completedAt: claimedAt
        });
      }

      trackServerEvent({
        eventType: SERVER_EVENTS.COURSE_COMPLETED,
        userId: profileId,
        courseId,
        props: { path: 'standard', earnedAt: claimedAt }
      });
    }
  }

  const canIssueCertificate = evaluation.eligibleForCertificate && !certificateEarnedAt;

  if (!canIssueCertificate) {
    return { ...evaluation, certificateEarnedAt, completedAt, isNewCompletion };
  }

  const certificatesEnabled = await orgHasCertificatesEnabled(courseRow.orgId);

  if (!certificatesEnabled) {
    return { ...evaluation, certificateEarnedAt, completedAt, isNewCompletion };
  }

  const earnedAt = new Date().toISOString();
  const didClaimCertificate = await claimMemberCertificateEarned(groupMemberId, earnedAt);
  certificateEarnedAt = earnedAt;

  if (didClaimCertificate) {
    isNewCompletion = true;

    let certificateIssue: {
      id: string;
      cycleNumber: number;
      expiresAt: string | null;
      status: string;
      verifyCode: string | null;
    } | null = null;

    if (courseRow.type !== 'COMPLIANCE') {
      try {
        const expiresAt = computeStandardCertificateExpiresAt(
          earnedAt,
          courseRow.certificate as { expiresAfterMonths?: number | null } | null
        );
        const issue = await ensureCertificateIssue({
          courseId,
          profileId,
          issuedAt: earnedAt,
          expiresAt,
          courseCompletionRecordId: null
        });

        if (issue) {
          certificateIssue = {
            id: issue.id,
            cycleNumber: issue.cycleNumber,
            expiresAt: issue.expiresAt,
            status: issue.status,
            verifyCode: issue.verifyCode
          };
        }
      } catch {
        certificateIssue = null;
      }

      const certificate = buildCertificateWebhookInput({
        courseRow,
        profileId,
        issuedAt: earnedAt,
        stored: certificateIssue
      });

      await emitWebhookEvent(courseRow.orgId, 'course.certificate.issued', {
        courseId,
        ...completionEventData,
        completedAt: earnedAt,
        certificate
      });
    }

    scheduleCertificationCompletionWork({
      courseId,
      profileId,
      groupMemberId,
      courseRow,
      earnedAt
    });

    if (courseRow.certificate?.isDownloadable) {
      trackServerEvent({
        eventType: SERVER_EVENTS.CERTIFICATE_ISSUED,
        userId: profileId,
        courseId,
        props: { path: 'standard', earnedAt }
      });
    }
  }

  return { ...evaluation, certificateEarnedAt, completedAt, isNewCompletion };
}

/**
 * Server-side guard for PDF certificate download (must match dashboard eligibility).
 * Throws 403 UPGRADE_REQUIRED when the org plan does not include certificates.
 */
export async function assertCertificateDownloadAllowed(courseId: string, profileId: string): Promise<void> {
  const evaluation = await evaluateCourseCertification(courseId, profileId);

  const [courseRow] = await getCourseById(courseId);

  if (!courseRow?.certificate?.isDownloadable) {
    throw new AppError('Certificate download is not enabled for this course', ErrorCodes.VALIDATION_ERROR, 403);
  }

  const orgId = await getCourseOrganizationId(courseId);
  if (!orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  await assertCertificatesEnabled(orgId);

  const hasEarnedPreviously = evaluation.certificateEarnedAt != null;

  if (!hasEarnedPreviously && (await pathCertificatesReplaceCourseCertificate(courseId, profileId))) {
    throw new AppError('Certificate is replaced by the learning path certificate', ErrorCodes.VALIDATION_ERROR, 403);
  }

  const canDownload = hasEarnedPreviously || evaluation.eligibleForCertificate;

  if (!canDownload) {
    throw new AppError('Course completion requirements not met', ErrorCodes.VALIDATION_ERROR, 403);
  }

  if (evaluation.certificateStatus === 'revoked') {
    throw new AppError('This certificate was revoked', ErrorCodes.VALIDATION_ERROR, 403);
  }

  if (!evaluation.certificateEarnedAt) return;

  const latestIssue = await getLatestCertificateByCourseProfile(courseId, profileId);
  if (courseRow.type === 'COMPLIANCE' && !latestIssue) return;

  const expiresAt = computeStandardCertificateExpiresAt(
    evaluation.certificateEarnedAt,
    courseRow.certificate as { expiresAfterMonths?: number | null } | null
  );

  try {
    await ensureCertificateIssue({
      courseId,
      profileId,
      cycleNumber: latestIssue?.cycleNumber ?? 1,
      issuedAt: evaluation.certificateEarnedAt,
      expiresAt,
      courseCompletionRecordId: null
    });
  } catch (error) {
    console.error('assertCertificateDownloadAllowed: failed to ensure certificate issue', error);
  }
}
