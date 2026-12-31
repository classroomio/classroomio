import { type DbOrTxClient, db } from '@cio/db/drizzle';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { sumAccountStorageBytes } from '@cio/db/queries/limits';
import { formatStorageBytes } from '@cio/utils/plans';

import { env } from '../../config/env';
import { getEffectiveOrgLimits } from '../organization/effective-limits';

/**
 * Throws `STORAGE_LIMIT_REACHED` (403) when storing `incomingBytes` more would take the account past its effective
 * storage limit (plan plus active add-ons and overrides), pooled across the parent organization and its academies.
 * An account already over its limit, or whose grant has ended, keeps what it has; only new uploads are refused.
 */
export async function assertStorageCapacityOrThrow(
  orgId: string,
  incomingBytes: number,
  dbClient: DbOrTxClient = db
): Promise<void> {
  if (!(incomingBytes > 0)) return;
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return;

  const effective = await getEffectiveOrgLimits(orgId, dbClient);
  const limitBytes = effective.limits.storageBytes.limit;

  if (!Number.isFinite(limitBytes)) return;

  const usedBytes = await sumAccountStorageBytes(effective.accountOrgIds, dbClient);

  if (usedBytes + incomingBytes <= limitBytes) return;

  if (limitBytes <= 0) {
    throw new AppError(
      'Uploading videos and documents requires a paid plan. Embed videos from YouTube or Vimeo instead.',
      ErrorCodes.STORAGE_LIMIT_REACHED,
      403,
      'storageBytes'
    );
  }

  const limitLabel = formatStorageBytes(limitBytes);
  throw new AppError(
    `This organization has reached its ${limitLabel} storage limit. Upgrade your plan or delete media to upload more.`,
    ErrorCodes.STORAGE_LIMIT_REACHED,
    403,
    'storageBytes'
  );
}
