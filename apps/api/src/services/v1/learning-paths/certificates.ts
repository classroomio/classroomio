import type {
  TPublicApiCertificateMetadata,
  TPublicApiDownloadLearningPathCertificateQuery,
  TPublicApiLearningPathCertificateIdParam,
  TPublicApiLearningPathMemberParam,
  TPublicApiLearningPathParam,
  TPublicApiListLearningPathCertificatesQuery,
  TPublicApiRevokeCertificate
} from '@cio/utils/validation/public-api';
import type { TCertificateEventAction } from '@cio/utils/certificate/certificate-events';

import { getOrganizationById } from '@cio/db/queries';
import { buildCertificateVerifyUrl } from '@cio/core/services/webhook/links';
import { resolveCertificateStatus } from '@cio/utils/certificate/certificate-status';
import { formatVerifyCode } from '@cio/utils/certificate/verify-code';

import {
  assembleLearningPathMemberCertificateRender,
  listLearningPathCertificatesService
} from '@api/services/learning-path/certificate';
import {
  getPathCertificateDetails,
  reinstatePathCertificate,
  revokePathCertificate,
  updatePathCertificateMetadata
} from '@api/services/learning-path/certificate-manage';
import { generateCertificatePdf, generateCertificatePng } from '@api/utils/certificate';

import { resolveManagedLearningPath } from './members';

function toPublicMetadata(metadata: unknown): Record<string, string> | null {
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    return metadata as Record<string, string>;
  }

  return null;
}

/** Pages the certificates issued for the path, valid, expired and revoked; tutors and admins only. */
export async function listPublicApiLearningPathCertificatesService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  query: TPublicApiListLearningPathCertificatesQuery
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const result = await listLearningPathCertificatesService(managed.path.id, managed.actorId, managed.orgRoles, query);
  const organization = await getOrganizationById(orgId);

  const items = result.items.map((item) => {
    const verifyCode = item.verifyCode ? formatVerifyCode(item.verifyCode) : null;
    const verifyUrl = verifyCode ? buildCertificateVerifyUrl(verifyCode, organization) : null;
    const status = resolveCertificateStatus({ revokedAt: item.revokedAt, expiresAt: item.expiresAt });

    return {
      id: item.id,
      memberId: item.memberId,
      profileId: item.profileId,
      fullname: item.fullname,
      email: item.email,
      certificateId: item.certificateId,
      verifyCode,
      verifyUrl,
      issuedAt: item.issuedAt,
      expiresAt: item.expiresAt,
      revokedAt: item.revokedAt,
      status
    };
  });

  return { items, pagination: result.pagination };
}

/** Full details of one path certificate with its revoke and reinstate history; tutors and admins only. */
export async function getPublicApiLearningPathCertificateDetailsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathCertificateIdParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const result = await getPathCertificateDetails(
    managed.path.id,
    params.certificateId,
    managed.actorId,
    managed.orgRoles
  );
  const organization = await getOrganizationById(orgId);
  const { certificate } = result;
  const verifyCode = certificate.verifyCode ? formatVerifyCode(certificate.verifyCode) : null;
  const verifyUrl = verifyCode ? buildCertificateVerifyUrl(verifyCode, organization) : null;
  const status = resolveCertificateStatus({ revokedAt: certificate.revokedAt, expiresAt: certificate.expiresAt });
  const events = result.events.map((event) => ({
    action: event.action as TCertificateEventAction,
    actorId: event.actorId,
    actorName: event.actorName,
    reason: event.reason,
    createdAt: event.createdAt
  }));

  return {
    id: certificate.id,
    certificateId: certificate.certificateId,
    learningPathId: certificate.learningPathId,
    profileId: certificate.profileId,
    fullname: result.profile?.fullname ?? null,
    email: result.profile?.email ?? null,
    verifyCode,
    verifyUrl,
    status,
    issuedAt: certificate.issuedAt,
    expiresAt: certificate.expiresAt ?? null,
    revokedAt: certificate.revokedAt ?? null,
    metadata: toPublicMetadata(certificate.metadata),
    events
  };
}

function toCertificateActionResult(certificate: {
  id: string;
  revokedAt: string | null;
  expiresAt: string | null;
  metadata: unknown;
}) {
  const status = resolveCertificateStatus({ revokedAt: certificate.revokedAt, expiresAt: certificate.expiresAt });

  return {
    certificateId: certificate.id,
    status,
    revokedAt: certificate.revokedAt ?? null,
    metadata: toPublicMetadata(certificate.metadata)
  };
}

/** Revokes a path certificate; the API key creator is recorded as who revoked it. Tutors and admins only. */
export async function revokePublicApiLearningPathCertificateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathCertificateIdParam,
  payload: TPublicApiRevokeCertificate
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const updated = await revokePathCertificate(
    managed.path.id,
    params.certificateId,
    managed.actorId,
    managed.orgRoles,
    payload
  );

  return toCertificateActionResult(updated);
}

/** Reinstates a revoked path certificate; the earlier revocation stays in its history. Tutors and admins only. */
export async function reinstatePublicApiLearningPathCertificateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathCertificateIdParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const updated = await reinstatePathCertificate(
    managed.path.id,
    params.certificateId,
    managed.actorId,
    managed.orgRoles
  );

  return toCertificateActionResult(updated);
}

/** Replaces the custom metadata of a path certificate; tutors and admins on a certificates plan only. */
export async function updatePublicApiLearningPathCertificateMetadataService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathCertificateIdParam,
  payload: TPublicApiCertificateMetadata
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const updated = await updatePathCertificateMetadata(
    managed.path.id,
    params.certificateId,
    managed.actorId,
    managed.orgRoles,
    payload.metadata
  );

  return toCertificateActionResult(updated);
}

/** Renders the valid certificate a path member earned as a PDF or PNG; tutors and admins on a certificates plan only. */
export async function downloadPublicApiLearningPathCertificateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathMemberParam,
  query: TPublicApiDownloadLearningPathCertificateQuery
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const renderInput = await assembleLearningPathMemberCertificateRender(
    managed.path.id,
    params.memberId,
    managed.actorId,
    managed.orgRoles
  );

  const file =
    query.format === 'png' ? await generateCertificatePng(renderInput) : await generateCertificatePdf(renderInput);

  return { file, format: query.format, pathName: managed.path.name };
}
