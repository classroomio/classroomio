import { getAppBaseUrl } from '@cio/core/config/dashboard-url';
import { getProfilesByIds } from '@cio/db/queries/auth/profile';
import {
  createCourseCertificateRequest,
  getCourseCertificateRequest,
  listCourseCertificateRequests,
  type TCertificateRequestReason,
  type TCourseCertificateRequestListItem
} from '@cio/db/queries/certificate';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { getCourseById, getCourseProgress } from '@cio/db/queries/course/course';
import { getOrganizationAdminEmails, getOrganizationById } from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';

import { enqueueTransactionalEmail } from '@api/services/jobs/email-jobs';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { orgHasCertificatesEnabled } from './certificate-plan';
import { toEffectiveCertificateSettings } from './certificate-settings';

export interface TCertificateRequestStatus {
  requestedAt: string | null;
}

async function resolveUnavailableReason(courseId: string): Promise<{
  reason: TCertificateRequestReason | null;
  orgId: string;
  courseTitle: string;
}> {
  const [course] = await getCourseById(courseId);
  const orgId = await getCourseOrganizationId(courseId);
  if (!course || !orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const certificatesEnabled = await orgHasCertificatesEnabled(orgId);
  const { isDownloadable } = toEffectiveCertificateSettings(course);

  if (!certificatesEnabled) {
    return { reason: 'PLAN', orgId, courseTitle: course.title };
  }

  return { reason: isDownloadable ? null : 'DISABLED', orgId, courseTitle: course.title };
}

async function assertCourseStudent(courseId: string, profileId: string): Promise<void> {
  const progress = await getCourseProgress(courseId, profileId);
  if (progress.roleId !== ROLE.STUDENT) {
    throw new AppError('Only students of this course can request its certificate', ErrorCodes.FORBIDDEN, 403);
  }
}

async function notifyOrgAdmins(input: {
  requestId: string;
  orgId: string;
  courseId: string;
  courseTitle: string;
  profileId: string;
  reason: TCertificateRequestReason;
}): Promise<void> {
  const org = await getOrganizationById(input.orgId);
  if (!org) return;

  const [admins, profiles] = await Promise.all([
    getOrganizationAdminEmails(input.orgId),
    getProfilesByIds([input.profileId])
  ]);
  const studentFullname = profiles[0]?.fullname || profiles[0]?.email || 'A student';
  const appBaseUrl = getAppBaseUrl();
  const actionUrl =
    input.reason === 'PLAN'
      ? `${appBaseUrl}/org/${org.siteName}?upgrade=true`
      : `${appBaseUrl}/courses/${input.courseId}/certificates?tab=settings`;

  for (const admin of admins) {
    try {
      await enqueueTransactionalEmail('certificateRequested', {
        to: admin.email,
        fields: {
          orgName: org.name,
          courseName: input.courseTitle,
          studentFullname,
          reason: input.reason,
          actionUrl
        },
        idempotencyKey: `certificate-request:${input.requestId}:${admin.email}`
      });
    } catch (error) {
      console.error('Failed to enqueue certificate request email:', error);
    }
  }
}

/** Whether the calling student already asked for this course's certificate. */
export async function getCertificateRequestStatus(
  courseId: string,
  profileId: string
): Promise<TCertificateRequestStatus> {
  const request = await getCourseCertificateRequest(courseId, profileId);

  return { requestedAt: request?.requestedAt ?? null };
}

/**
 * Records a student's request for a course certificate that is not available, because the org is on the Free plan
 * or the course has certificates turned off, and emails every org admin once. Asking again returns the first request
 * and sends nothing.
 */
export async function requestCourseCertificate(
  courseId: string,
  profileId: string
): Promise<TCertificateRequestStatus> {
  await assertCourseStudent(courseId, profileId);

  const existing = await getCourseCertificateRequest(courseId, profileId);
  if (existing) {
    return { requestedAt: existing.requestedAt };
  }

  const { reason, orgId, courseTitle } = await resolveUnavailableReason(courseId);
  if (!reason) {
    throw new AppError(
      'Certificates are already available for this course',
      ErrorCodes.CERTIFICATE_ALREADY_AVAILABLE,
      409
    );
  }

  const created = await createCourseCertificateRequest({ courseId, profileId, reason });
  if (!created) {
    return getCertificateRequestStatus(courseId, profileId);
  }

  await notifyOrgAdmins({ requestId: created.id, orgId, courseId, courseTitle, profileId, reason });

  return { requestedAt: created.requestedAt };
}

/** The students who asked for a course's certificate. The caller checks the course team or org admin rule. */
export async function listCertificateRequests(
  courseId: string,
  query: { page: number; limit: number }
): Promise<{
  items: TCourseCertificateRequestListItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const { items, total } = await listCourseCertificateRequests(courseId, query);
  const totalPages = Math.ceil(total / query.limit);

  return { items, pagination: { page: query.page, limit: query.limit, total, totalPages } };
}
