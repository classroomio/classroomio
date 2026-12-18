import { AppError, ErrorCodes } from '@api/utils/errors';
import { getAccountPrimary } from '@cio/db/queries/account';
import { upsertOrganizationAddon } from '@cio/db/queries/limits';
import { isPlanLimitResource, readAddonProductGrant } from '@cio/utils/plans';
import type { TSyncOrgAddon } from '@cio/utils/validation/organization';

export type SyncedOrganizationAddon = {
  isActive: boolean;
  limitKey: string;
  quantity: number;
};

/**
 * Records the state of an add-on Polar subscription from a verified provider event. The limit it grants comes from the
 * product's metadata (`feature` and `amount`) and the subscription's seat count multiplies it; only an active
 * subscription grants anything. The grant sits on the account root, so a child academy's event lands on its parent.
 */
export async function syncOrganizationAddon(input: TSyncOrgAddon): Promise<SyncedOrganizationAddon> {
  const grant = readAddonProductGrant(input.productMetadata);

  if (!grant || !isPlanLimitResource(grant.limitKey)) {
    throw new AppError('Product does not grant a known limit', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const accountRoot = await getAccountPrimary(input.orgId);

  if (!accountRoot) {
    throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  const quantity = input.seats ?? 1;
  const isActive = input.status === 'active';

  const saved = await upsertOrganizationAddon({
    orgId: accountRoot.id,
    subscriptionId: input.subscriptionId,
    productId: input.productId,
    limitKey: grant.limitKey,
    amountPerUnit: grant.amountPerUnit,
    quantity,
    isActive,
    currentPeriodEnd: input.currentPeriodEnd,
    payload: input.payload
  });

  if (!saved) {
    throw new AppError('Subscription belongs to another organization', ErrorCodes.CONFLICT, 409);
  }

  return { isActive: saved.isActive, limitKey: saved.limitKey, quantity: saved.quantity };
}
