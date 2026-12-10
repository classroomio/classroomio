import type { TCertificateRevoke } from '@cio/utils/validation/certificate/manage';

import { db } from '@cio/db/drizzle';
import { getProfileById } from '@cio/db/queries';
import {
  getLearningPathCertificate,
  getLearningPathCertificateById,
  getMemberByPathAndProfile,
  insertLearningPathCertificateEvent,
  listLearningPathCertificateEvents,
  reinstateLearningPathCertificate,
  revokeLearningPathCertificate,
  updateLearningPathCertificateMetadata
} from '@cio/db/queries/learning-path';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertCertificatesEnabled } from '@api/services/course/certificate-plan';

import { assertCanManageLearningPath, resolveLearningPath } from './learning-path';

async function getPathCertificateOrThrow(pathId: string, certificateId: string) {
  const certificate = await getLearningPathCertificateById(certificateId);

  if (!certificate || certificate.learningPathId !== pathId) {
    throw new AppError('Certificate not found', ErrorCodes.LEARNING_PATH_CERTIFICATE_NOT_FOUND, 404);
  }

  return certificate;
}

async function buildCertificateDetails(
  path: Awaited<ReturnType<typeof resolveLearningPath>>,
  certificate: NonNullable<Awaited<ReturnType<typeof getLearningPathCertificateById>>>
) {
  const profile = await getProfileById(certificate.profileId);
  const revokedByProfile = certificate.revokedBy ? await getProfileById(certificate.revokedBy) : null;
  const revokedByName = revokedByProfile?.fullname ?? null;
  const events = await listLearningPathCertificateEvents(certificate.id);

  return {
    certificate: { ...certificate, revokedByName },
    events,
    profile: profile ? { id: profile.id, fullname: profile.fullname, email: profile.email } : null,
    learningPath: { id: path.id, title: path.name }
  };
}

/**
 * Returns the certificate of a learner in the path with the learner, the path, who revoked it and its
 * revoke/reinstate activity log, newest first. Path tutors and org admins only.
 */
export async function getPathMemberCertificateDetails(
  pathId: string,
  profileId: string,
  userId: string,
  orgRoles: Record<string, number> | undefined
) {
  const path = await resolveLearningPath(pathId);
  await assertCanManageLearningPath(path, userId, orgRoles);

  const member = await getMemberByPathAndProfile(path.id, profileId);
  const certificate = member ? await getLearningPathCertificate(member.id) : null;

  if (!certificate) {
    throw new AppError('Certificate not found', ErrorCodes.LEARNING_PATH_CERTIFICATE_NOT_FOUND, 404);
  }

  return buildCertificateDetails(path, certificate);
}

/**
 * Same details as {@link getPathMemberCertificateDetails}, looked up by certificate id; a certificate of another
 * path is a 404.
 */
export async function getPathCertificateDetails(
  pathId: string,
  certificateId: string,
  userId: string,
  orgRoles: Record<string, number> | undefined
) {
  const path = await resolveLearningPath(pathId);
  await assertCanManageLearningPath(path, userId, orgRoles);

  const certificate = await getPathCertificateOrThrow(path.id, certificateId);

  return buildCertificateDetails(path, certificate);
}

/**
 * Revokes a certificate of the path on behalf of `actorId`. Revocation is never plan-gated, so an organization can
 * still withdraw a certificate after a downgrade. Throws 400 when the certificate is already revoked.
 */
export async function revokePathCertificate(
  pathId: string,
  certificateId: string,
  actorId: string,
  orgRoles: Record<string, number> | undefined,
  payload: TCertificateRevoke
) {
  const path = await resolveLearningPath(pathId);
  await assertCanManageLearningPath(path, actorId, orgRoles);

  const certificate = await getPathCertificateOrThrow(path.id, certificateId);

  if (certificate.revokedAt) {
    throw new AppError('Certificate already revoked', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const revokeReason = payload.note ? `${payload.reason} · ${payload.note}` : payload.reason;
  const revokedAt = new Date().toISOString();

  const updated = await db.transaction(async (tx) => {
    const revoked = await revokeLearningPathCertificate(
      certificateId,
      { revokedAt, revokedBy: actorId, revokeReason },
      tx
    );

    if (!revoked) return null;

    await insertLearningPathCertificateEvent(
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
 * Clears the revocation of a certificate of the path and records `actorId` in its activity log, which keeps the
 * earlier revocation. Throws 400 when the certificate is not revoked.
 */
export async function reinstatePathCertificate(
  pathId: string,
  certificateId: string,
  actorId: string,
  orgRoles: Record<string, number> | undefined
) {
  const path = await resolveLearningPath(pathId);
  await assertCanManageLearningPath(path, actorId, orgRoles);

  await getPathCertificateOrThrow(path.id, certificateId);

  const updated = await db.transaction(async (tx) => {
    const reinstated = await reinstateLearningPathCertificate(certificateId, tx);

    if (!reinstated) return null;

    await insertLearningPathCertificateEvent({ certificateIssueId: certificateId, action: 'reinstated', actorId }, tx);

    return reinstated;
  });

  if (!updated) {
    throw new AppError('Certificate is not revoked', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return updated;
}

/**
 * Replaces the custom metadata of a certificate of the path. Needs a plan with certificates, and a revoked
 * certificate cannot be edited (400).
 */
export async function updatePathCertificateMetadata(
  pathId: string,
  certificateId: string,
  actorId: string,
  orgRoles: Record<string, number> | undefined,
  metadata: Record<string, string>
) {
  const path = await resolveLearningPath(pathId);
  await assertCanManageLearningPath(path, actorId, orgRoles);
  await assertCertificatesEnabled(path.organizationId);

  const certificate = await getPathCertificateOrThrow(path.id, certificateId);

  if (certificate.revokedAt) {
    throw new AppError('Cannot edit metadata of a revoked certificate', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const updated = await updateLearningPathCertificateMetadata(certificateId, metadata);

  if (!updated) {
    throw new AppError('Cannot edit metadata of a revoked certificate', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return updated;
}
