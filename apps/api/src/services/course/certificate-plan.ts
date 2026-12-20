import { orgHasCertificatesEnabled } from '@cio/core/services/organization/plan-features';
import { getCourseById, getCourseOrganizationId } from '@cio/db/queries';
import type { TCourse } from '@cio/db/types';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { toEffectiveCertificateSettings } from './certificate-settings';

export { orgHasCertificatesEnabled };

/**
 * Server-side twin of the dashboard's free-plan certificate lock. Throws 403 UPGRADE_REQUIRED on the Basic plan.
 */
export async function assertCertificatesEnabled(orgId: string): Promise<void> {
  if (!(await orgHasCertificatesEnabled(orgId))) {
    throw new AppError('Certificates require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403);
  }
}

function toPlanGatedSettings(course: Pick<TCourse, 'certificate'>): string {
  const { isDownloadable, design, deadline, emailMessage } = toEffectiveCertificateSettings(course);

  return JSON.stringify({ isDownloadable, design, deadline, emailMessage });
}

/**
 * For course updates that carry `certificate`. Dashboard forms send the stored settings back on every save, so only
 * a change to the effective settings needs the plan. The legacy `theme` string is compared through the resolved
 * design template, so a default theme the dashboard fills in is not a change.
 */
export async function assertCertificateChangeAllowed(
  courseId: string,
  certificate: TCourse['certificate'] | undefined
): Promise<void> {
  if (certificate === undefined) return;

  const [course] = await getCourseById(courseId);
  if (!course) return;

  const current = toPlanGatedSettings(course);
  const next = toPlanGatedSettings({ ...course, certificate });
  if (current === next) return;

  const orgId = await getCourseOrganizationId(courseId);
  if (!orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  await assertCertificatesEnabled(orgId);
}
