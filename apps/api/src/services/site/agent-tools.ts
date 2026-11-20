import { tool } from 'ai';

import { describeSiteBlockCatalog } from '@cio/utils/site-builder';
import {
  ZPublicApiCreateSitePage,
  ZPublicApiInsertSiteBlocks,
  ZPublicApiSetSiteTheme,
  ZPublicApiSiteBlockParam,
  ZPublicApiSitePageParam,
  ZPublicApiUpdateSiteBlock
} from '@cio/utils/validation/public-api';
import {
  insertPublicApiSiteBlocksService,
  removePublicApiSiteBlockService,
  updatePublicApiSiteBlockService
} from '@api/services/v1/site/blocks';
import {
  createPublicApiSitePageService,
  getPublicApiSitePageService,
  listPublicApiSitePagesService
} from '@api/services/v1/site/pages';
import { setPublicApiSiteThemeService } from '@api/services/v1/site/theme';

const WORKING_COPY_RULE =
  "Changes are saved to the page's working copy and go live only when a person publishes the site in the dashboard; there is no publish tool.";

const ZInsertSiteBlocksInput = ZPublicApiSitePageParam.extend(ZPublicApiInsertSiteBlocks.shape);
const ZUpdateSiteBlockInput = ZPublicApiSiteBlockParam.extend(ZPublicApiUpdateSiteBlock.shape);

/**
 * Site Builder tools for an organization-level assistant. They call the same services as the public API, so org-admin
 * access, plan limits, sanitising and the working-copy-only rule apply unchanged. `userId` must be the signed-in person.
 */
export function buildSiteAgentTools(orgId: string, userId: string) {
  return {
    list_site_pages: tool({
      description: "List the site's pages with their ids and the current theme. Call it first to find a page id.",
      inputSchema: ZPublicApiSitePageParam.omit({ pageId: true }),
      execute: async () => listPublicApiSitePagesService(orgId, userId)
    }),

    get_site_page: tool({
      description:
        "Get a page's working copy with the ids of its sections, columns and blocks. Call it before changing or removing a block.",
      inputSchema: ZPublicApiSitePageParam,
      execute: async ({ pageId }) => getPublicApiSitePageService(orgId, userId, pageId)
    }),

    create_site_page: tool({
      description: 'Create a blank public page (paid plan on ClassroomIO Cloud). Fill it with insert_site_blocks.',
      inputSchema: ZPublicApiCreateSitePage,
      execute: async (args) => createPublicApiSitePageService(orgId, userId, args)
    }),

    insert_site_blocks: tool({
      description: [
        'Insert blocks into a page, each in its own new section at an index or together in an existing column.',
        WORKING_COPY_RULE,
        'Block types, layout variants and props (a paid plan is needed where marked):',
        describeSiteBlockCatalog()
      ].join('\n'),
      inputSchema: ZInsertSiteBlocksInput,
      execute: async (args) => {
        const { pageId, ...payload } = args;

        return insertPublicApiSiteBlocksService(orgId, userId, pageId, ZPublicApiInsertSiteBlocks.parse(payload));
      }
    }),

    update_site_block: tool({
      description: `Change one block's props, variant or style: each prop you send replaces that prop whole and null removes it. Props per block type are listed in insert_site_blocks. ${WORKING_COPY_RULE}`,
      inputSchema: ZUpdateSiteBlockInput,
      execute: async (args) => {
        const { pageId, blockId, ...payload } = args;

        return updatePublicApiSiteBlockService(
          orgId,
          userId,
          pageId,
          blockId,
          ZPublicApiUpdateSiteBlock.parse(payload)
        );
      }
    }),

    remove_site_block: tool({
      description: `Remove one block, and its section when it was the last block in it. ${WORKING_COPY_RULE}`,
      inputSchema: ZPublicApiSiteBlockParam,
      execute: async ({ pageId, blockId }) => removePublicApiSiteBlockService(orgId, userId, pageId, blockId)
    }),

    set_site_theme: tool({
      description: `Set the site theme to a preset, or to custom with an optional base preset and colour, font, radius or spacing overrides. Only the free preset is free; other presets and overrides need a paid plan. ${WORKING_COPY_RULE}`,
      inputSchema: ZPublicApiSetSiteTheme,
      execute: async (args) => setPublicApiSiteThemeService(orgId, userId, args)
    })
  };
}
