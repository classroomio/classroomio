import type {
  TPublicApiCertificateIdParam,
  TPublicApiCertificateMetadata,
  TPublicApiCourseCertificateMemberParam,
  TPublicApiCourseParam,
  TPublicApiDownloadCourseCertificateQuery,
  TPublicApiListCourseCertificatesQuery,
  TPublicApiPaginationQuery,
  TPublicApiRevokeCertificate,
  TPublicApiUpdateCourseCertificate
} from '@cio/utils/validation/public-api';

import { ROLE } from '@cio/utils/constants';
import { db } from '@cio/db/drizzle';
import { updateCourse } from '@cio/core/services/course/course';
import { getCourseById, getCourseByIdForUpdate } from '@cio/db/queries/course/course';
import { getCourseMember, getPaginatedCourseMembers } from '@cio/db/queries/course/people';
import { assembleCertificateRender } from '@api/services/course/certificate';
import { toEffectiveCertificateSettings } from '@api/services/course/certificate-settings';
import { assertCertificateExpiryChangeAllowed, assertCertificatesEnabled } from '@api/services/course/certificate-plan';
import { listCertificateRequests } from '@api/services/course/certificate-request';
import { generateCertificatePdf, generateCertificatePng } from '@api/utils/certificate';
import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  ensureCertificateIssue,
  computeStandardCertificateExpiresAt
} from '@api/services/certificate/ensure-certificate';
import {
  getCertificateById,
  getLatestCertificateByCourseProfile,
  getLatestCertificatesByCourseProfiles,
  listCertificateIssueEvents
} from '@cio/db/queries/certificate/certificate';
import {
  reinstateCourseCertificate,
  revokeCourseCertificate,
  updateCourseCertificateMetadata
} from '@api/services/certificate/manage';
import { getOrganizationById, getProfileById } from '@cio/db/queries';
import { buildCertificateVerifyUrl } from '@cio/core/services/webhook/links';
import { resolveCertificateStatus } from '@cio/utils/certificate/certificate-status';
import type { TCertificateEventAction } from '@cio/utils/certificate/certificate-events';
import { formatVerifyCode } from '@cio/utils/certificate/verify-code';
import { getVerifyCertificatePublicView } from '@api/services/certificate/verify';
import {
  assertCourseBelongsToOrganization,
  assertCourseMemberOrOrgAdmin,
  assertCourseTeamMemberOrOrgAdmin
} from '@api/services/v1/shared';

async function getActiveCourse(courseId: string) {
  const [course] = await getCourseById(courseId);
  if (!course || course.status !== 'ACTIVE') {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  return course;
}

export async function getPublicApiCourseCertificateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseMemberOrOrgAdmin(params.courseId, actorId);

  const course = await getActiveCourse(params.courseId);

  return toEffectiveCertificateSettings(course);
}

/**
 * Merges the payload into the stored settings under a row lock: omitted fields are kept, `null` clears a field, and
 * `design` is replaced whole. Returns the effective settings after the save.
 */
export async function updatePublicApiCourseCertificateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam,
  payload: TPublicApiUpdateCourseCertificate
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);
  await assertCertificatesEnabled(orgId);

  return db.transaction(async (tx) => {
    const [existingCourse] = await getCourseByIdForUpdate(params.courseId, tx);
    if (!existingCourse || existingCourse.status !== 'ACTIVE') {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    await assertCertificateExpiryChangeAllowed(
      orgId,
      existingCourse.certificate?.expiresAfterMonths,
      payload.expiresAfterMonths,
      tx
    );

    const theme = payload.theme ?? payload.design?.templateId;
    const certificate = {
      ...existingCourse.certificate,
      ...payload,
      ...(theme !== undefined && { theme })
    };

    const { course } = await updateCourse(params.courseId, { certificate }, tx);

    return toEffectiveCertificateSettings(course);
  });
}

export async function listPublicApiCourseCertificatesService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam,
  query: TPublicApiListCourseCertificatesQuery
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);

  const result = await getPaginatedCourseMembers(params.courseId, {
    ...query,
    roleId: ROLE.STUDENT,
    certificateEarned: true
  });

  const profileIds = result.items.map((m) => m.profileId).filter((id): id is string => !!id);
  const certIssues = await getLatestCertificatesByCourseProfiles(params.courseId, profileIds);
  const certByProfile = new Map(certIssues.map((c) => [c.profileId, c]));

  const org = await getOrganizationById(orgId);

  const items = result.items.map((member) => {
    const cert = member.profileId ? (certByProfile.get(member.profileId) ?? null) : null;
    const verifyCode = cert?.verifyCode ? formatVerifyCode(cert.verifyCode) : null;
    const verifyUrl = verifyCode ? buildCertificateVerifyUrl(verifyCode, org) : null;
    const status = cert ? resolveCertificateStatus({ revokedAt: cert.revokedAt, expiresAt: cert.expiresAt }) : null;

    return {
      memberId: member.id,
      profileId: member.profileId,
      fullname: member.profile?.fullname ?? null,
      email: member.profile?.email ?? member.email ?? null,
      certificateEarnedAt: member.certificateEarnedAt,
      certificationEmailSentAt: member.certificationEmailSentAt,
      certificateId: cert?.id ?? null,
      verifyCode,
      verifyUrl,
      status,
      expiresAt: cert?.expiresAt ?? null,
      revokedAt: cert?.revokedAt ?? null
    };
  });

  const pagination = {
    page: result.page,
    limit: result.limit,
    total: result.total,
    totalPages: result.totalPages
  };

  return { items, pagination };
}

/**
 * Renders the certificate a student of the course has earned, as the student would download it. Throws 404 when the
 * member is not a student of this course or has not earned the certificate.
 */
export async function downloadPublicApiCourseCertificateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseCertificateMemberParam,
  query: TPublicApiDownloadCourseCertificateQuery
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);
  await assertCertificatesEnabled(orgId);
  await getActiveCourse(params.courseId);

  const member = await getCourseMember(params.courseId, params.memberId);
  if (!member || member.roleId !== ROLE.STUDENT || !member.certificateEarnedAt || !member.profileId) {
    throw new AppError('Certificate not found', ErrorCodes.NOT_FOUND, 404);
  }

  const issuedAt = new Date(member.certificateEarnedAt).toISOString();
  const [courseRow] = await getCourseById(params.courseId);
  const existing = await getLatestCertificateByCourseProfile(params.courseId, member.profileId!);
  if (!existing || !existing.verifyCode) {
    const expiresAt = computeStandardCertificateExpiresAt(
      issuedAt,
      (courseRow?.certificate as { expiresAfterMonths?: number | null } | null) ?? null
    );
    await ensureCertificateIssue({
      courseId: params.courseId,
      profileId: member.profileId!,
      cycleNumber: existing?.cycleNumber ?? 1,
      issuedAt,
      expiresAt,
      courseCompletionRecordId: null
    });
  }

  const renderInput = await assembleCertificateRender(
    params.courseId,
    {
      studentName: member.profile?.fullname || 'Recipient',
      studentId: member.profileId,
      issuedAt
    },
    undefined,
    member.profileId
  );

  const file =
    query.format === 'png' ? await generateCertificatePng(renderInput) : await generateCertificatePdf(renderInput);

  return { file, format: query.format, courseName: renderInput.data.courseName };
}

export async function verifyPublicApiCertificateService(orgId: string, code: string) {
  const result = await getVerifyCertificatePublicView(code, orgId);
  if (!result) {
    throw new AppError('Certificate not found', ErrorCodes.NOT_FOUND, 404);
  }

  return result;
}

export async function getPublicApiCertificateDetailsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCertificateIdParam
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);

  const certificate = await getCertificateById(params.certificateId);
  if (!certificate || certificate.courseId !== params.courseId) {
    throw new AppError('Certificate not found', ErrorCodes.NOT_FOUND, 404);
  }

  const profile = await getProfileById(certificate.profileId);
  const org = await getOrganizationById(orgId);

  const verifyCode = certificate.verifyCode ? formatVerifyCode(certificate.verifyCode) : null;
  const verifyUrl = verifyCode ? buildCertificateVerifyUrl(verifyCode, org) : null;
  const status = resolveCertificateStatus({ revokedAt: certificate.revokedAt, expiresAt: certificate.expiresAt });
  const metadata =
    certificate.metadata && typeof certificate.metadata === 'object' && !Array.isArray(certificate.metadata)
      ? (certificate.metadata as Record<string, string>)
      : null;
  const eventRows = await listCertificateIssueEvents(certificate.id);
  const events = eventRows.map((event) => ({
    action: event.action as TCertificateEventAction,
    actorId: event.actorId,
    actorName: event.actorName,
    reason: event.reason,
    createdAt: event.createdAt
  }));

  return {
    certificateId: certificate.id,
    courseId: certificate.courseId,
    profileId: certificate.profileId,
    fullname: profile?.fullname ?? null,
    email: profile?.email ?? null,
    verifyCode,
    verifyUrl,
    status,
    issuedAt: certificate.issuedAt,
    expiresAt: certificate.expiresAt ?? null,
    revokedAt: certificate.revokedAt ?? null,
    metadata,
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
  const metadata =
    certificate.metadata && typeof certificate.metadata === 'object' && !Array.isArray(certificate.metadata)
      ? (certificate.metadata as Record<string, string>)
      : null;

  return { certificateId: certificate.id, status, revokedAt: certificate.revokedAt ?? null, metadata };
}

export async function revokePublicApiCertificateService(
  orgId: string,
  actorId: string,
  params: TPublicApiCertificateIdParam,
  payload: TPublicApiRevokeCertificate
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);

  const updated = await revokeCourseCertificate(params.courseId, params.certificateId, actorId, payload);

  return toCertificateActionResult(updated);
}

export async function reinstatePublicApiCertificateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCertificateIdParam
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);

  const updated = await reinstateCourseCertificate(params.courseId, params.certificateId, actorId);

  return toCertificateActionResult(updated);
}

export async function updatePublicApiCertificateMetadataService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCertificateIdParam,
  payload: TPublicApiCertificateMetadata
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);

  const updated = await updateCourseCertificateMetadata(params.courseId, params.certificateId, payload.metadata);

  return toCertificateActionResult(updated);
}

export async function listPublicApiCourseCertificateRequestsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam,
  query: TPublicApiPaginationQuery
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);

  return listCertificateRequests(params.courseId, query);
}
