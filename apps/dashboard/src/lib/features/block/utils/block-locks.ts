import { derived } from 'svelte/store';
import type { TBlockType } from '@cio/utils/validation/block';
import { currentOrgLimits } from '$lib/utils/store/org';
import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
import { getLockedBlockTypes } from './block-lock-utils';

/** Block types the current org has to upgrade to add. */
export const lockedBlockTypes = derived(currentOrgLimits, ($limits) => getLockedBlockTypes($limits));

/**
 * Opens the upgrade modal when `type` is locked.
 * @returns true when the modal opened, so the caller must not add the block.
 */
export function openUpgradeForLockedBlock(type: TBlockType, lockedTypes: readonly TBlockType[]): boolean {
  if (!lockedTypes.includes(type)) return false;

  openUpgradeModal();

  return true;
}
