import type { TCertificateRevoke } from '@cio/utils/validation/certificate/manage';

import {
  getCertificateById,
  getLatestCertificateByCourseProfile,
  insertCertificateIssueEvent,
  listCertificateIssueEvents,
  reinstateCertificate,
  revokeCertificate,
  updateCertificateMetadata
} from '@cio/db/queries/certificate/certificate';
import { db } from '@cio/db/drizzle';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { getCourseById, getProfileById } from '@cio/db/queries';
import { assertCertificatesEnabled } from '@api/services/course/certificate-plan';
import { AppError, ErrorCodes } from '@api/utils/errors';

async function getCourseCertificateOrThrow(courseId: string, certificateId: string) {
  const certificate = await getCertificateById(certificateId);
  if (!certificate || certificate.courseId !== courseId) {
    throw new AppError('Certificate not found', ErrorCodes.NOT_FOUND, 404);
  }

  return certificate;
}

/**
 * Returns the latest certificate of a learner in the course with the learner, the course, who revoked it and its
 * revoke/reinstate activity log, newest first.
 */
export async function getCourseMemberCertificateDetails(courseId: string, profileId: string) {
  const [courseRow] = await getCourseById(courseId);
  if (!courseRow) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const certificate = await getLatestCertificateByCourseProfile(courseId, profileId);
  if (!certificate) {
    throw new AppError('Certificate not found', ErrorCodes.NOT_FOUND, 404);
  }

  const profile = await getProfileById(profileId);
  const revokedByProfile = certificate.revokedBy ? await getProfileById(certificate.revokedBy) : null;
  const revokedByName = revokedByProfile?.fullname ?? null;
  const events = await listCertificateIssueEvents(certificate.id);

  return {
    certificate: { ...certificate, revokedByName },
    events,
    profile: profile ? { id: profile.id, fullname: profile.fullname, email: profile.email } : null,
    course: { id: courseRow.id, title: courseRow.title }
  };
}

/**
 * Revokes a certificate of the course on behalf of `actorId`. Revocation is never plan-gated, so an organization can
 * still withdraw a certificate after a downgrade. Throws 400 when the certificate is already revoked.
 */
export async function revokeCourseCertificate(
  courseId: string,
  certificateId: string,
  actorId: string,
  payload: TCertificateRevoke
) {
  const certificate = await getCourseCertificateOrThrow(courseId, certificateId);
  if (certificate.revokedAt) {
    throw new AppError('Certificate already revoked', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const revokeReason = payload.note ? `${payload.reason} · ${payload.note}` : payload.reason;
  const revokedAt = new Date().toISOString();
  const updated = await db.transaction(async (tx) => {
    const revoked = await revokeCertificate(certificateId, { revokedAt, revokedBy: actorId, revokeReason }, tx);
    if (!revoked) return null;

    await insertCertificateIssueEvent(
      { certificateIssueId: certificateId, action: 'revoked', actorId, reason: revokeReason, createdAt: revokedAt },
      tx
    );

    return revoked;
  });
  if (!updated) {
    throw new AppError('Certificate already revoked', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return updated;
}

/**
 * Clears the revocation of a certificate of the course and records `actorId` in its activity log, which keeps the
 * earlier revocation. Throws 400 when the certificate is not revoked.
 */
export async function reinstateCourseCertificate(courseId: string, certificateId: string, actorId: string | null) {
  await getCourseCertificateOrThrow(courseId, certificateId);

  const updated = await db.transaction(async (tx) => {
    const reinstated = await reinstateCertificate(certificateId, tx);
    if (!reinstated) return null;

    await insertCertificateIssueEvent({ certificateIssueId: certificateId, action: 'reinstated', actorId }, tx);

    return reinstated;
  });
  if (!updated) {
    throw new AppError('Certificate is not revoked', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return updated;
}

/**
 * Replaces the custom field values of a certificate of the course. Custom fields need a plan with certificates, and a
 * revoked certificate cannot be edited (400).
 */
export async function updateCourseCertificateMetadata(
  courseId: string,
  certificateId: string,
  metadata: Record<string, string>
) {
  const organizationId = await getCourseOrganizationId(courseId);
  if (!organizationId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  await assertCertificatesEnabled(organizationId);

  const certificate = await getCourseCertificateOrThrow(courseId, certificateId);
  if (certificate.revokedAt) {
    throw new AppError('Cannot edit metadata of a revoked certificate', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const updated = await updateCertificateMetadata(certificateId, metadata);
  if (!updated) {
    throw new AppError('Cannot edit metadata of a revoked certificate', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return updated;
}
