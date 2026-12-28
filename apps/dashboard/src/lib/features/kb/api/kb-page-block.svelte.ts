import { ErrorCodes } from '@cio/utils/constants';
import { BaseApiWithErrors, classroomio, hasErrorCode } from '$lib/utils/services/api';
import { t } from '$lib/utils/functions/translations';
import { snackbar } from '$features/ui/snackbar/store';
import type { TBlockLocaleCode } from '@cio/utils/validation/block';
import { listKbHeadingAnchors, type TKbHeadingAnchor } from '@cio/utils/functions/kb-heading-anchors';
import { KB_PAGE_BLOCK_LOCALE } from '../utils/kb-page-block-owner';
import type {
  CreateKbPageBlockRequest,
  ListKbPageBlocksRequest,
  MoveKbPagePlacementRequest,
  RemoveKbPagePlacementRequest,
  UpdateKbPageBlockLocaleRequest,
  UpdateKbPageBlockRequest
} from '../utils/types';

type KbPageParams = { kbPageId: string };

class KbPageBlockApi extends BaseApiWithErrors {
  async list(params: KbPageParams) {
    return this.execute<ListKbPageBlocksRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].blocks.$get({ param: params }),
      logContext: 'loading kb page blocks'
    });
  }

  /** The headings of a page, for linking to one of its sections; empty when the page cannot be read. */
  async listHeadings(params: KbPageParams): Promise<TKbHeadingAnchor[]> {
    const result = await this.list(params);
    const contents = (result?.data ?? []).flatMap((block) => block.contents[KB_PAGE_BLOCK_LOCALE] ?? []);

    return listKbHeadingAnchors(contents);
  }

  async create(params: KbPageParams, json: Parameters<CreateKbPageBlockRequest>[0]['json']) {
    return this.execute<CreateKbPageBlockRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].blocks.$post({ param: params, json }),
      logContext: 'creating kb page block'
    });
  }

  async movePlacement(
    params: KbPageParams & { placementId: string },
    json: Parameters<MoveKbPagePlacementRequest>[0]['json']
  ) {
    return this.execute<MoveKbPagePlacementRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].blocks.placements[':placementId'].move.$put({ param: params, json }),
      logContext: 'moving kb page block'
    });
  }

  async removePlacement(params: KbPageParams & { placementId: string }) {
    return this.execute<RemoveKbPagePlacementRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].blocks.placements[':placementId'].$delete({ param: params }),
      logContext: 'removing kb page block'
    });
  }

  async updateData(params: KbPageParams & { blockId: string }, json: Parameters<UpdateKbPageBlockRequest>[0]['json']) {
    return this.execute<UpdateKbPageBlockRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].blocks[':blockId'].$patch({ param: params, json }),
      logContext: 'updating kb page block',
      onError: (error) => {
        if (hasErrorCode(error, ErrorCodes.BLOCK_VERSION_CONFLICT)) return;

        const reason = error.message;
        snackbar.error(t.get('course.navItem.lessons.materials.blocks.save_failed', { reason }));
      }
    });
  }

  async updateLocale(
    params: KbPageParams & { blockId: string; locale: TBlockLocaleCode },
    json: Parameters<UpdateKbPageBlockLocaleRequest>[0]['json']
  ) {
    return this.execute<UpdateKbPageBlockLocaleRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].blocks[':blockId'].locale[':locale'].$put({ param: params, json }),
      logContext: 'saving kb page block text'
    });
  }
}

export const kbPageBlockApi = /* @__PURE__ */ new KbPageBlockApi();
