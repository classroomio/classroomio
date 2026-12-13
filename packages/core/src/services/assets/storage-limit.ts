import { AppError, ErrorCodes } from '@cio/utils/errors';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';
import { sumOrganizationStorageBytes } from '@cio/db/queries/assets';
import { formatStorageBytes, getPlanLimit } from '@cio/utils/plans';

import { env } from '../../config/env';

/**
 * Throws `STORAGE_LIMIT_REACHED` (403) when storing `incomingBytes` more would take the organization past its plan's
 * storage limit. An organization already over its limit keeps what it has; only new uploads are refused.
 */
export async function assertStorageCapacityOrThrow(orgId: string, incomingBytes: number): Promise<void> {
  if (!(incomingBytes > 0)) return;
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return;

  const activePlan = await getActiveOrganizationPlan(orgId);
  const limitBytes = getPlanLimit('storageBytes', activePlan?.planName);

  if (!Number.isFinite(limitBytes)) return;

  const usedBytes = await sumOrganizationStorageBytes(orgId);

  if (usedBytes + incomingBytes <= limitBytes) return;

  if (limitBytes <= 0) {
    throw new AppError(
      'Uploading videos and documents requires a paid plan. Embed videos from YouTube or Vimeo instead.',
      ErrorCodes.STORAGE_LIMIT_REACHED,
      403
    );
  }

  const limitLabel = formatStorageBytes(limitBytes);
  throw new AppError(
    `This organization has reached its ${limitLabel} storage limit. Upgrade your plan or delete media to upload more.`,
    ErrorCodes.STORAGE_LIMIT_REACHED,
    403
  );
}
