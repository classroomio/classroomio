import { AppError, ErrorCodes } from '@api/utils/errors';

import { getCourseTeachers } from '@cio/db/queries/course/people';
import { getCourseWithOrgData } from '@cio/db/queries/course';
import { buildEmailFromName, buildEmailBranding } from '@cio/email';
import { enqueueTransactionalEmail } from '@api/services/jobs';
import { trackServerEvent, SERVER_EVENTS } from '@cio/tracking';
import { getAppBaseUrl } from '@cio/core/config/dashboard-url';
import { emitCourseWebhookEvent } from '@cio/core/services/webhook/emit';
import { getProfileByEmail } from '@cio/db/queries/auth';
import { getOrganizationMemberIdByOrgAndProfile } from '@cio/db/queries/organization';
import { getOrganizationCanRemoveBranding } from '@cio/db/queries/organization/branding';

export interface PaymentRequestData {
  courseId: string;
  studentEmail: string;
  studentFullname: string;
}

/**
 * Creates a payment request and sends emails to teacher and student
 * @param data Payment request data
 */
async function findRequesterMemberId(organizationId: string | null | undefined, profileId: string | undefined) {
  if (!organizationId || !profileId) return null;

  return getOrganizationMemberIdByOrgAndProfile(organizationId, profileId);
}

/**
 * Announces the request to the organization's webhooks. A failure is logged and never fails the request.
 */
async function emitPaymentRequestWebhookEvent(data: PaymentRequestData, organizationId: string | null | undefined) {
  try {
    const requester = await getProfileByEmail(data.studentEmail.toLowerCase().trim());
    const requesterMemberId = await findRequesterMemberId(organizationId, requester?.id);
    const requesterProfileId = requesterMemberId ? (requester?.id ?? null) : null;

    await emitCourseWebhookEvent(data.courseId, 'course.payment_request.created', {
      profileId: requesterProfileId,
      email: data.studentEmail,
      studentName: data.studentFullname || null
    });
  } catch (error) {
    console.error('emitPaymentRequestWebhookEvent error:', error);
  }
}

export async function createPaymentRequest(data: PaymentRequestData) {
  try {
    // Get course and organization data
    const course = await getCourseWithOrgData(data.courseId);

    if (!course || course.isPrivate) {
      throw new AppError('Course not found', ErrorCodes.NOT_FOUND, 404);
    }

    const courseName = course.courseTitle || '';
    const orgName = course.orgName || 'ClassroomIO';
    const canRemoveBranding = await getOrganizationCanRemoveBranding(course.orgId);
    const branding = buildEmailBranding({
      name: course.orgName,
      avatarUrl: course.orgAvatarUrl,
      theme: course.orgTheme,
      canRemoveBranding
    });
    const groupId = course.groupId;

    if (!groupId) {
      throw new AppError('Course group not found', ErrorCodes.NOT_FOUND, 404);
    }

    // Get first teacher (TUTOR or ADMIN) email
    const teacherResult = await getCourseTeachers({ groupId, limit: 1 });

    if (teacherResult.length === 0 || !teacherResult[0]?.email) {
      throw new AppError('No teacher found for this course', ErrorCodes.NOT_FOUND, 404);
    }

    const teacherEmail = teacherResult[0].email;

    const appBaseUrl = getAppBaseUrl();
    const courseUrl = `${appBaseUrl}/courses/${data.courseId}`;
    const autoEnrollUrl = `${appBaseUrl}/courses/${data.courseId}/people?grantAccess=${encodeURIComponent(data.studentEmail)}`;

    try {
      await enqueueTransactionalEmail('teacherStudentBuyRequest', {
        to: teacherEmail,
        fields: {
          courseName,
          studentEmail: data.studentEmail,
          studentFullname: data.studentFullname,
          courseUrl,
          autoEnrollUrl,
          branding
        },
        from: buildEmailFromName('ClassroomIO'),
        idempotencyKey: `payment-request:teacher:${data.courseId}:${data.studentEmail}`
      });
    } catch (emailError) {
      console.error('Failed to enqueue teacher buy request email:', emailError);
    }

    try {
      await enqueueTransactionalEmail('studentProvePayment', {
        to: data.studentEmail,
        fields: {
          courseName,
          teacherEmail,
          studentFullname: data.studentFullname,
          orgName,
          branding
        },
        from: buildEmailFromName(`${orgName} - ClassroomIO`),
        replyTo: teacherEmail,
        organizationId: course.orgId,
        idempotencyKey: `payment-request:student:${data.courseId}:${data.studentEmail}`
      });
    } catch (emailError) {
      console.error('Failed to enqueue student payment proof email:', emailError);
    }

    trackServerEvent({
      eventType: SERVER_EVENTS.ENROLLMENT_STARTED,
      courseId: data.courseId,
      props: { path: 'payment-request', orgName }
    });

    await emitPaymentRequestWebhookEvent(data, course.orgId);

    return {
      success: true,
      courseName,
      teacherEmail
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create payment request',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}
