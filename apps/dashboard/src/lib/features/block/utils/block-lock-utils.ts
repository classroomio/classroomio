import type { OrgUsageLimits } from '@cio/utils/plans';
import type { TBlockType } from '@cio/utils/validation/block';

const STORAGE_BLOCK_TYPES: readonly TBlockType[] = ['html'];

/**
 * Block types locked when the org's plan includes no storage.
 * Nothing is locked while the limits are unknown.
 */
export function getLockedBlockTypes(limits: OrgUsageLimits): readonly TBlockType[] {
  return limits.storageBytes?.limit === 0 ? STORAGE_BLOCK_TYPES : [];
}
