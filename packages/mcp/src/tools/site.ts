import { describeSiteBlockCatalog } from '@cio/utils/site-builder';
import {
  ZPublicApiCreateSitePage,
  ZPublicApiInsertSiteBlocks,
  ZPublicApiSetSiteChrome,
  ZPublicApiSetSiteTheme,
  ZPublicApiSiteBlockParam,
  ZPublicApiSitePageParam,
  ZPublicApiUpdateSiteBlock,
  ZPublicApiUpdateSitePage
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

const ORG_ADMIN_RULE = 'the API key creator must be an org admin';
const WORKING_COPY_RULE =
  'Changes are saved to the working copy and go live only when a person publishes the site in the dashboard; there is no publish tool.';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const CREATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const UPDATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true };

const NO_INPUT = {} as ZodRawShapeCompat;

export const ZInsertSiteBlocksToolInput = ZPublicApiSitePageParam.extend(ZPublicApiInsertSiteBlocks.shape);
export const ZUpdateSiteBlockToolInput = ZPublicApiSiteBlockParam.extend(ZPublicApiUpdateSiteBlock.shape);
export const ZUpdateSitePageToolInput = ZPublicApiSitePageParam.extend(ZPublicApiUpdateSitePage.shape);

const asText = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });

const toShape = (schema: { shape: unknown }) => schema.shape as ZodRawShapeCompat;

export function registerSiteTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'list_site_pages',
    `List the site's pages with their ids and the current theme; ${ORG_ADMIN_RULE}. Call it first to find a page id.`,
    NO_INPUT,
    READ_ONLY,
    async () => asText(await apiClient.listSitePages())
  );

  server.tool(
    'get_site_page',
    `Get a page's working copy with the ids of its sections, columns and blocks; ${ORG_ADMIN_RULE}. Call it before changing or removing a block.`,
    toShape(ZPublicApiSitePageParam),
    READ_ONLY,
    async (args) => asText(await apiClient.getSitePage(ZPublicApiSitePageParam.parse(args).pageId))
  );

  server.tool(
    'create_site_page',
    `Create a blank public page (paid plan on ClassroomIO Cloud); ${ORG_ADMIN_RULE}. Fill it with insert_site_blocks.`,
    toShape(ZPublicApiCreateSitePage),
    CREATE,
    async (args) => asText(await apiClient.createSitePage(ZPublicApiCreateSitePage.parse(args)))
  );

  server.tool(
    'update_site_page',
    `Change a page's title, slug, SEO settings, header link (showInNav) or access; ${ORG_ADMIN_RULE}. seo replaces the page's whole SEO settings, system pages keep their slug and learners-only access needs a paid plan. ${WORKING_COPY_RULE}`,
    toShape(ZUpdateSitePageToolInput),
    UPDATE,
    async (args) => {
      const { pageId, ...payload } = ZUpdateSitePageToolInput.parse(args);

      return asText(await apiClient.updateSitePage(pageId, ZPublicApiUpdateSitePage.parse(payload)));
    }
  );

  server.tool(
    'insert_site_blocks',
    [
      `Insert blocks into a page, each in its own new section at an index or together in an existing column; ${ORG_ADMIN_RULE}.`,
      WORKING_COPY_RULE,
      'Block types, layout variants and props (a paid plan is needed where marked):',
      describeSiteBlockCatalog()
    ].join('\n'),
    toShape(ZInsertSiteBlocksToolInput),
    CREATE,
    async (args) => {
      const { pageId, ...payload } = ZInsertSiteBlocksToolInput.parse(args);

      return asText(await apiClient.insertSiteBlocks(pageId, ZPublicApiInsertSiteBlocks.parse(payload)));
    }
  );

  server.tool(
    'update_site_block',
    `Change one block's props, variant or style: each prop you send replaces that prop whole and null removes it. Props per block type are listed in insert_site_blocks; ${ORG_ADMIN_RULE}. ${WORKING_COPY_RULE}`,
    toShape(ZUpdateSiteBlockToolInput),
    UPDATE,
    async (args) => {
      const { pageId, blockId, ...payload } = ZUpdateSiteBlockToolInput.parse(args);

      return asText(await apiClient.updateSiteBlock(pageId, blockId, ZPublicApiUpdateSiteBlock.parse(payload)));
    }
  );

  server.tool(
    'remove_site_block',
    `Remove one block, and its section when it was the last block in it; ${ORG_ADMIN_RULE}. ${WORKING_COPY_RULE}`,
    toShape(ZPublicApiSiteBlockParam),
    DESTRUCTIVE,
    async (args) => {
      const { pageId, blockId } = ZPublicApiSiteBlockParam.parse(args);

      return asText(await apiClient.removeSiteBlock(pageId, blockId));
    }
  );

  server.tool(
    'set_site_theme',
    `Set the site theme to a preset, or to custom with an optional base preset and colour, font, radius or spacing overrides; ${ORG_ADMIN_RULE}. Only the free preset is free; other presets and overrides need a paid plan. ${WORKING_COPY_RULE}`,
    toShape(ZPublicApiSetSiteTheme),
    UPDATE,
    async (args) => asText(await apiClient.setSiteTheme(ZPublicApiSetSiteTheme.parse(args)))
  );

  server.tool(
    'get_site_chrome',
    `Get the site's working chrome: header (logo, navigation, call to action), announcement bar, footer, cookie banner, floating contact, profile and posts settings; ${ORG_ADMIN_RULE}. Call it before set_site_chrome.`,
    NO_INPUT,
    READ_ONLY,
    async () => asText(await apiClient.getSiteChrome())
  );

  server.tool(
    'set_site_chrome',
    `Replace the site's whole chrome (header, announcement bar, footer, cookie banner, floating contact, profile and posts settings); ${ORG_ADMIN_RULE}. It replaces everything, so read it with get_site_chrome first and send it all back with only your changes. ${WORKING_COPY_RULE}`,
    toShape(ZPublicApiSetSiteChrome),
    UPDATE,
    async (args) => asText(await apiClient.setSiteChrome(ZPublicApiSetSiteChrome.parse(args)))
  );

  server.tool(
    'get_site_checks',
    `Run the pre-publish checks over every page's working copy and the chrome; ${ORG_ADMIN_RULE}. errors (such as broken links, plan-gated content or incomplete forms) block publishing and warnings do not, so fix the errors before asking a person to publish.`,
    NO_INPUT,
    READ_ONLY,
    async () => asText(await apiClient.getSiteChecks())
  );
}
