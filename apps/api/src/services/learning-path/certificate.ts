import { AppError, ErrorCodes } from '@api/utils/errors';
import type { TLearningPathCertificateDownloadRequest } from '@cio/utils/validation/learning-path';
import { CERTIFICATE_ISSUED_SEQ_LENGTH } from '@cio/utils/functions';
import {
  getLearningPathCertificate,
  issueLearningPathCertificate,
  getMemberById,
  getMemberByPathAndProfile,
  listLearningPathCertificateIssues
} from '@cio/db/queries/learning-path';
import { getOrganizationById } from '@cio/db/queries';
import { getActiveOrganizationMemberIdByOrgAndProfile } from '@cio/db/queries/organization';
import {
  buildCertificateRenderInput,
  resolveCertificateDesign,
  resolveCertificateRecipientName,
  type CertificateRenderInput
} from '@api/utils/certificate';

import { getDashboardBaseUrl } from '@cio/core/config/dashboard-url';
import { formatVerifyCode } from '@cio/utils/certificate/verify-code';
import { resolveCertificateStatus } from '@cio/utils/certificate/certificate-status';

import { assertCanManageLearningPath, resolveLearningPath } from './learning-path';
import { orgHasCertificatesEnabled } from '@api/utils/plan-features';
import { assertCertificatesEnabled } from '@api/services/course/certificate-plan';

const PREVIEW_VERIFY_CODE = 'ABCD-EF01';

export type TIssuedLearningPathCertificate = {
  certificateId: string;
  issuedAt: string;
  verifyCode: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
};

type TCertificateOrganization = Awaited<ReturnType<typeof getOrganizationById>>;

/**
 * Adds the verify block data to a render: the printed code, the public verify URL on the organization's own
 * host, and the derived status. Without an issued record (preview) it prints a sample code.
 */
function withVerifyData(
  renderInput: CertificateRenderInput,
  organization: TCertificateOrganization,
  issued: TIssuedLearningPathCertificate | null
): CertificateRenderInput {
  const rawVerifyCode = issued ? issued.verifyCode : PREVIEW_VERIFY_CODE;
  const verifyCode = rawVerifyCode ? formatVerifyCode(rawVerifyCode) : null;

  const baseUrl = getDashboardBaseUrl({
    siteName: organization?.siteName ?? null,
    customDomain: organization?.customDomain ?? null,
    isCustomDomainVerified: organization?.isCustomDomainVerified ?? null
  }).replace(/\/$/, '');

  const verifyUrl = verifyCode ? `${baseUrl}/verify?code=${encodeURIComponent(verifyCode)}` : null;
  const status = issued
    ? resolveCertificateStatus({ revokedAt: issued.revokedAt, expiresAt: issued.expiresAt })
    : 'valid';

  return { ...renderInput, data: { ...renderInput.data, verifyCode, verifyUrl, status } };
}

/** Loads the path, org and certificate design a download needs, in one place. */
async function resolvePathCertificateContext(pathId: string, userId: string) {
  const path = await resolveLearningPath(pathId);

  const organization = await getOrganizationById(path.organizationId);

  const design = resolveCertificateDesign(path.certificate);

  const studentName = await resolveCertificateRecipientName(userId);

  const orgName = organization?.name ?? '';
  const orgLogoUrl = organization?.avatarUrl ?? undefined;

  return { path, design, studentName, orgName, orgLogoUrl, organization };
}

/**
 * Throws unless the caller can preview the path certificate design.
 */
export async function assertLearningPathCertificatePreviewAllowed(
  pathId: string,
  userId: string,
  orgRoles?: Record<string, number>
): Promise<void> {
  const path = await resolveLearningPath(pathId);

  await assertCanManageLearningPath(path, userId, orgRoles);
}

/**
 * Throws unless the caller completed the path, is still an active member of its organization, and a
 * certificate was issued.
 * Returns the issued record so the render uses the stored id/date instead of client input.
 */
export async function assertLearningPathCertificateDownloadAllowed(
  pathId: string,
  userId: string
): Promise<TIssuedLearningPathCertificate> {
  const path = await resolveLearningPath(pathId);
  const member = await getMemberByPathAndProfile(path.id, userId);

  if (!member || member.removedAt || member.status !== 'COMPLETED' || !path.certificate?.isDownloadable) {
    throw new AppError('Certificate not available', ErrorCodes.UNAUTHORIZED, 403);
  }

  const activeOrgMemberId = await getActiveOrganizationMemberIdByOrgAndProfile(path.organizationId, userId);

  if (!activeOrgMemberId) {
    throw new AppError('Certificate not available', ErrorCodes.UNAUTHORIZED, 403);
  }

  const certificatesEnabled = await orgHasCertificatesEnabled(path.organizationId);

  if (!certificatesEnabled) {
    throw new AppError('Certificates are not available on your plan', ErrorCodes.UNAUTHORIZED, 403);
  }

  const existing = await getLearningPathCertificate(member.id);
  const issued =
    existing ??
    (await issueLearningPathCertificate({
      learningPathId: path.id,
      learningPathMemberId: member.id,
      profileId: userId,
      idFormat: path.certificate?.design?.idFormat,
      expiresAfterMonths: path.certificate?.expiresAfterMonths
    }));

  if (issued.revokedAt) {
    throw new AppError('Certificate has been revoked', ErrorCodes.UNAUTHORIZED, 403);
  }

  return {
    certificateId: issued.certificateId,
    issuedAt: issued.issuedAt,
    verifyCode: issued.verifyCode,
    revokedAt: issued.revokedAt,
    expiresAt: issued.expiresAt
  };
}

/**
 * Preview render for path team members. A caller-supplied sample name is
 * allowed here only (permission-gated); student download ignores it.
 */
export async function assembleLearningPathOwnerPreviewRender(
  pathId: string,
  userId: string,
  body: TLearningPathCertificateDownloadRequest
): Promise<CertificateRenderInput> {
  const context = await resolvePathCertificateContext(pathId, userId);
  const previewName = body.studentName?.trim() || context.studentName;

  const renderInput = buildCertificateRenderInput(context.design, {
    recipientName: previewName,
    courseName: context.path.name,
    courseDescription: context.path.description ?? '',
    orgName: context.orgName,
    orgLogoUrl: context.orgLogoUrl,
    studentId: body.studentId,
    issuedAt: body.issuedAt,
    idSeqLength: CERTIFICATE_ISSUED_SEQ_LENGTH
  });

  return withVerifyData(renderInput, context.organization, null);
}

/**
 * Student download render. The certificate id/date always come from the
 * issued record — never from the request body.
 */
export async function assembleLearningPathCertificateRender(
  pathId: string,
  userId: string,
  body: TLearningPathCertificateDownloadRequest,
  issued: TIssuedLearningPathCertificate
): Promise<CertificateRenderInput> {
  // Student download must resolve recipient name from profile, ignoring client input
  const context = await resolvePathCertificateContext(pathId, userId);

  const renderInput = buildCertificateRenderInput(context.design, {
    recipientName: context.studentName,
    courseName: context.path.name,
    courseDescription: context.path.description ?? '',
    orgName: context.orgName,
    orgLogoUrl: context.orgLogoUrl,
    certificateId: issued.certificateId,
    issuedAt: issued.issuedAt
  });

  return withVerifyData(renderInput, context.organization, issued);
}

/**
 * Pages the certificates issued for a path, valid and revoked; path tutors and org admins only.
 */
export async function listLearningPathCertificatesService(
  pathId: string,
  userId: string,
  orgRoles: Record<string, number> | undefined,
  query: { page: number; limit: number; search?: string }
) {
  const path = await resolveLearningPath(pathId);
  await assertCanManageLearningPath(path, userId, orgRoles);

  const { items, total } = await listLearningPathCertificateIssues(path.id, query);
  const totalPages = Math.ceil(total / query.limit);

  return { items, pagination: { page: query.page, limit: query.limit, total, totalPages } };
}

/**
 * Render input for the valid certificate a path member earned, as the member would download it; path tutors and
 * org admins only. Throws 403 UPGRADE_REQUIRED without a certificates plan and 404 when no valid certificate exists.
 */
export async function assembleLearningPathMemberCertificateRender(
  pathId: string,
  memberId: string,
  userId: string,
  orgRoles?: Record<string, number>
): Promise<CertificateRenderInput> {
  const path = await resolveLearningPath(pathId);
  await assertCanManageLearningPath(path, userId, orgRoles);
  await assertCertificatesEnabled(path.organizationId);

  const member = await getMemberById(memberId);

  if (!member || member.learningPathId !== path.id) {
    throw new AppError('Certificate not found', ErrorCodes.LEARNING_PATH_CERTIFICATE_NOT_FOUND, 404);
  }

  const issued = await getLearningPathCertificate(member.id);

  if (!issued || issued.status !== 'valid') {
    throw new AppError('Certificate not found', ErrorCodes.LEARNING_PATH_CERTIFICATE_NOT_FOUND, 404);
  }

  const issuedRecord = {
    certificateId: issued.certificateId,
    issuedAt: issued.issuedAt,
    verifyCode: issued.verifyCode,
    revokedAt: issued.revokedAt,
    expiresAt: issued.expiresAt
  };

  return assembleLearningPathCertificateRender(path.id, member.profileId, {}, issuedRecord);
}
