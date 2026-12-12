import { getAppBaseUrl } from '@cio/core/config/dashboard-url';
import { getProfilesByIds } from '@cio/db/queries/auth/profile';
import {
  createCourseCertificateRequest,
  getCourseCertificateRequest,
  listCourseCertificateRequests,
  markCourseCertificateRequestNotified,
  type TCertificateRequestReason,
  type TCourseCertificateRequestListItem
} from '@cio/db/queries/certificate';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { getCourseById, getCourseProgress } from '@cio/db/queries/course/course';
import { getOrganizationAdminEmails, getOrganizationById } from '@cio/db/queries/organization';
import type { TCourseCertificateRequest } from '@cio/db/types';
import { ROLE } from '@cio/utils/constants';

import { isRedisConfigured } from '@cio/jobs';
import { enqueueTransactionalEmail } from '@api/services/jobs/email-jobs';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { orgHasCertificatesEnabled } from './certificate-plan';
import { toEffectiveCertificateSettings } from './certificate-settings';

export interface TCertificateRequestStatus {
  requestedAt: string | null;
}

async function loadCourseContext(
  courseId: string
): Promise<{ orgId: string; courseTitle: string; isDownloadable: boolean }> {
  const [course] = await getCourseById(courseId);
  const orgId = await getCourseOrganizationId(courseId);
  if (!course || !orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const { isDownloadable } = toEffectiveCertificateSettings(course);

  return { orgId, courseTitle: course.title, isDownloadable };
}

async function resolveUnavailableReason(
  orgId: string,
  isDownloadable: boolean
): Promise<TCertificateRequestReason | null> {
  const certificatesEnabled = await orgHasCertificatesEnabled(orgId);
  if (!certificatesEnabled) return 'PLAN';

  return isDownloadable ? null : 'DISABLED';
}

async function assertCourseStudent(courseId: string, profileId: string): Promise<void> {
  const progress = await getCourseProgress(courseId, profileId);
  if (progress.roleId !== ROLE.STUDENT) {
    throw new AppError('Only students of this course can request its certificate', ErrorCodes.FORBIDDEN, 403);
  }
}

/**
 * Queues the request email for every verified org admin. Returns whether all of them were queued; false when the
 * email queue is not configured, so the request stays pending until it is.
 */
async function notifyOrgAdmins(input: {
  requestId: string;
  orgId: string;
  courseId: string;
  courseTitle: string;
  profileId: string;
  reason: TCertificateRequestReason;
}): Promise<boolean> {
  if (!isRedisConfigured()) return false;

  const org = await getOrganizationById(input.orgId);
  if (!org) return false;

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
  let allQueued = true;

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
      allQueued = false;
      console.error('Failed to enqueue certificate request email:', error);
    }
  }

  return allQueued;
}

/**
 * Queues the admin emails of a request that has not reached every admin yet, and records once they all are queued.
 * The per-admin idempotency key keeps an admin who already got the email from getting it again.
 */
async function deliverPendingNotification(request: TCourseCertificateRequest): Promise<void> {
  if (request.notifiedAt) return;

  const { orgId, courseTitle } = await loadCourseContext(request.courseId);
  const allQueued = await notifyOrgAdmins({
    requestId: request.id,
    orgId,
    courseId: request.courseId,
    courseTitle,
    profileId: request.profileId,
    reason: request.reason as TCertificateRequestReason
  });

  if (allQueued) {
    await markCourseCertificateRequestNotified(request.id);
  }
}

/**
 * Whether the calling student already asked for this course's certificate. Retries the admin emails of a request
 * whose emails could not all be queued, so a queue outage does not leave the admins unaware.
 */
export async function getCertificateRequestStatus(
  courseId: string,
  profileId: string
): Promise<TCertificateRequestStatus> {
  const request = await getCourseCertificateRequest(courseId, profileId);
  if (!request) {
    return { requestedAt: null };
  }

  await deliverPendingNotification(request);

  return { requestedAt: request.requestedAt };
}

/**
 * Records a student's request for a course certificate that is not available, because the org is on the Free plan
 * or the course has certificates turned off, and emails every org admin once. Asking again returns the first request
 * and only retries admin emails that could not be queued.
 */
export async function requestCourseCertificate(
  courseId: string,
  profileId: string
): Promise<TCertificateRequestStatus> {
  await assertCourseStudent(courseId, profileId);

  const existing = await getCourseCertificateRequest(courseId, profileId);
  if (existing) {
    await deliverPendingNotification(existing);

    return { requestedAt: existing.requestedAt };
  }

  const { orgId, isDownloadable } = await loadCourseContext(courseId);
  const reason = await resolveUnavailableReason(orgId, isDownloadable);
  if (!reason) {
    throw new AppError(
      'Certificates are already available for this course',
      ErrorCodes.CERTIFICATE_ALREADY_AVAILABLE,
      409
    );
  }

  const created = await createCourseCertificateRequest({ courseId, profileId, reason });
  const request = created ?? (await getCourseCertificateRequest(courseId, profileId));
  if (!request) {
    throw new AppError('Failed to request certificate', ErrorCodes.INTERNAL_ERROR, 500);
  }

  await deliverPendingNotification(request);

  return { requestedAt: request.requestedAt };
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
