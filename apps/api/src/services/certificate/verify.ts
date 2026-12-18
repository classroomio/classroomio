import { getCertificateByVerifyCode } from '@cio/db/queries/certificate/certificate';
import { getCourseById, getOrganizationById, getProfileById } from '@cio/db/queries';
import {
  getLearningPathByIdIncludingDeleted,
  getLearningPathCertificateByVerifyCode
} from '@cio/db/queries/learning-path';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { normalizeVerifyCode, formatVerifyCode } from '@cio/utils/certificate/verify-code';
import { resolveCertificateStatus } from '@cio/utils/certificate/certificate-status';
import { resolveCertificateDesign } from '@cio/certificates';

export interface VerifyPublicView {
  type: 'course' | 'learning_path';
  status: 'valid' | 'expired' | 'revoked';
  recipientName: string;
  title: string;
  /** Same value as `title`; kept so existing API clients keep working. */
  courseTitle: string;
  orgName: string;
  orgLogoUrl?: string;
  accentColor: string;
  issuedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  certificateCode: string;
  metadata: Record<string, string> | null;
}

function toMetadata(value: unknown): Record<string, string> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, string>;
  }

  return null;
}

/**
 * Resolves a printed verify code to the public view of its certificate, whether it was issued for a course or a
 * learning path (both share one code namespace). Returns null for a malformed or unknown code, and for a
 * certificate outside `organizationId` when one is given, so callers cannot tell those cases apart.
 */
export async function getVerifyCertificatePublicView(
  rawCode: string,
  organizationId?: string
): Promise<VerifyPublicView | null> {
  const normalized = normalizeVerifyCode(rawCode);
  if (!normalized) return null;

  const courseView = await getCourseCertificateView(normalized, organizationId);
  if (courseView) return courseView;

  return getLearningPathCertificateView(normalized, organizationId);
}

async function getCourseCertificateView(
  normalizedCode: string,
  organizationId?: string
): Promise<VerifyPublicView | null> {
  const issue = await getCertificateByVerifyCode(normalizedCode);
  if (!issue) return null;

  const certificateOrgId = await getCourseOrganizationId(issue.courseId);
  if (organizationId && certificateOrgId !== organizationId) return null;

  const [courseRow] = await getCourseById(issue.courseId);
  if (!courseRow) return null;

  const profile = await getProfileById(issue.profileId);
  if (!profile) return null;

  const organization = certificateOrgId ? await getOrganizationById(certificateOrgId) : null;
  const design = resolveCertificateDesign(courseRow.certificate);

  return {
    type: 'course',
    status: resolveCertificateStatus({ revokedAt: issue.revokedAt, expiresAt: issue.expiresAt }),
    recipientName: profile.fullname ?? 'Recipient',
    title: courseRow.title,
    courseTitle: courseRow.title,
    orgName: organization?.name ?? 'Organization',
    orgLogoUrl: organization?.avatarUrl ?? undefined,
    accentColor: design.accentColor,
    issuedAt: issue.issuedAt,
    expiresAt: issue.expiresAt ?? null,
    revokedAt: issue.revokedAt ?? null,
    certificateCode: formatVerifyCode(issue.verifyCode ?? normalizedCode),
    metadata: toMetadata(issue.metadata)
  };
}

async function getLearningPathCertificateView(
  normalizedCode: string,
  organizationId?: string
): Promise<VerifyPublicView | null> {
  const issue = await getLearningPathCertificateByVerifyCode(normalizedCode);
  if (!issue) return null;

  const path = await getLearningPathByIdIncludingDeleted(issue.learningPathId);
  if (!path) return null;

  if (organizationId && path.organizationId !== organizationId) return null;

  const profile = await getProfileById(issue.profileId);
  if (!profile) return null;

  const organization = await getOrganizationById(path.organizationId);
  const design = resolveCertificateDesign(path.certificate);

  return {
    type: 'learning_path',
    status: resolveCertificateStatus({ revokedAt: issue.revokedAt, expiresAt: issue.expiresAt }),
    recipientName: profile.fullname ?? 'Recipient',
    title: path.name,
    courseTitle: path.name,
    orgName: organization?.name ?? 'Organization',
    orgLogoUrl: organization?.avatarUrl ?? undefined,
    accentColor: design.accentColor,
    issuedAt: issue.issuedAt,
    expiresAt: issue.expiresAt ?? null,
    revokedAt: issue.revokedAt ?? null,
    certificateCode: formatVerifyCode(issue.verifyCode ?? normalizedCode),
    metadata: toMetadata(issue.metadata)
  };
}
