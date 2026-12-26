import { assertOrgPlanFeature, orgHasCertificatesEnabled } from '@cio/core/services/organization/plan-features';
import { PLAN_FEATURE } from '@cio/utils/plans';
import { type DbOrTxClient, db } from '@cio/db/drizzle';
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

/**
 * Certificate expiry is the verifiable-certificate feature. Throws 403 UPGRADE_REQUIRED (field 'verifiableCertificates')
 * when a save sets or changes a non-null expiry without Growth or above. Clearing it and re-saving the stored value stay
 * allowed so a downgraded org keeps what it already has.
 */
export async function assertCertificateExpiryChangeAllowed(
  orgId: string,
  currentMonths: number | null | undefined,
  nextMonths: number | null | undefined,
  dbClient: DbOrTxClient = db
): Promise<void> {
  if (nextMonths == null || nextMonths === (currentMonths ?? null)) return;

  await assertOrgPlanFeature(
    orgId,
    PLAN_FEATURE.VERIFIABLE_CERTIFICATES,
    'Verifiable certificates with expiry require the Growth plan or higher',
    dbClient
  );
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
  const currentExpiry = toEffectiveCertificateSettings(course).expiresAfterMonths;
  const nextExpiry = toEffectiveCertificateSettings({ certificate }).expiresAfterMonths;
  const expiryChanged = nextExpiry !== null && nextExpiry !== currentExpiry;
  if (current === next && !expiryChanged) return;

  const orgId = await getCourseOrganizationId(courseId);
  if (!orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  await assertCertificatesEnabled(orgId);
  await assertCertificateExpiryChangeAllowed(orgId, currentExpiry, nextExpiry);
}
