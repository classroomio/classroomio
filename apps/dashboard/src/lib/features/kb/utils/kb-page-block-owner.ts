import type { TLocale } from '@cio/db/types';
import { ErrorCodes } from '@cio/utils/constants';
import type { TBlockType } from '@cio/utils/validation/block';
import type { BlockOwner, BlockRecord } from '$features/block/utils/types';
import { hasErrorCode } from '$lib/utils/services/api';
import { kbPageBlockApi } from '../api/kb-page-block.svelte';

/** Kb pages are written in one locale; the page has no language switcher. */
export const KB_PAGE_BLOCK_LOCALE: TLocale = 'en';

/** The Add content row on a kb page, with Slides beside the lesson set. */
export const KB_PAGE_DOCK_BLOCK_TYPES: readonly TBlockType[] = ['note', 'document', 'video', 'slides', 'image', 'html'];

/** Blocks on a page sit close together so the page reads as one document. */
export const KB_PAGE_BLOCK_SPACING_CLASS = 'gap-2';

/**
 * Points a block list at one kb page's block endpoints. Pages have no per-placement settings, so
 * `updatePlacement` saves nothing.
 */
export function createKbPageBlockOwner(kbPageId: string): BlockOwner {
  const params = { kbPageId };
  const recordOf = (result: { data: BlockRecord } | null | undefined) => result?.data ?? null;

  return {
    list: async () => (await kbPageBlockApi.list(params))?.data ?? null,
    create: async (input) => recordOf(await kbPageBlockApi.create(params, input)),
    updateData: async (blockId, data, expectedVersion) => {
      const result = await kbPageBlockApi.updateData({ ...params, blockId }, { data, expectedVersion });
      if (result) return { status: 'saved', record: result.data };

      const error = kbPageBlockApi.lastError;
      if (error && hasErrorCode(error, ErrorCodes.BLOCK_VERSION_CONFLICT)) {
        return { status: 'conflict', reason: error.message };
      }

      return { status: 'failed' };
    },
    updateContent: async (blockId, locale, content, expectedVersion) =>
      recordOf(await kbPageBlockApi.updateLocale({ ...params, blockId, locale }, { content, expectedVersion })),
    updatePlacement: async () => null,
    move: async (placementId, anchor) =>
      recordOf(await kbPageBlockApi.movePlacement({ ...params, placementId }, anchor)),
    remove: async (placementId) => Boolean(await kbPageBlockApi.removePlacement({ ...params, placementId }))
  };
}
