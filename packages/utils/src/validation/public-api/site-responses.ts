import * as z from 'zod';

import { SITE_PAGE_ACCESS_VALUES, SITE_PAGE_KIND_VALUES, SITE_PAGE_STATUS_VALUES } from '../../constants/site';
import { SITE_PUBLISH_CHECK_CODES, ZSiteChrome } from '../site';

const ZPublicApiSiteBlockResponse = z.object({
  id: z.string(),
  kind: z.literal('block'),
  type: z.string().describe('Block type key from the block catalog'),
  variant: z.string().optional(),
  props: z.record(z.string(), z.unknown()).describe('Block props as stored; the catalog lists each type'),
  style: z.record(z.string(), z.unknown()).optional()
});

const ZPublicApiSiteColumnResponse = z.object({
  id: z.string(),
  kind: z.literal('column'),
  blocks: z.array(ZPublicApiSiteBlockResponse)
});

const ZPublicApiSiteSectionResponse = z.object({
  id: z.string(),
  kind: z.literal('section'),
  anchor: z.string().optional(),
  style: z.record(z.string(), z.unknown()).describe('Background, vertical padding and width of the section'),
  columns: z.array(ZPublicApiSiteColumnResponse)
});

export const ZPublicApiSitePageSummaryResponse = z.object({
  id: z.string().uuid(),
  kind: z.enum(SITE_PAGE_KIND_VALUES),
  slug: z.string().describe('Empty for the home page'),
  title: z.string(),
  status: z.enum(SITE_PAGE_STATUS_VALUES).describe('PUBLISHED once a person has published the page at least once'),
  showInNav: z.boolean(),
  access: z.enum(SITE_PAGE_ACCESS_VALUES),
  position: z.number(),
  draftVersion: z.number().describe('Increases with every save of the working copy'),
  updatedAt: z.string()
});

export const ZPublicApiSitePagesResponse = z.object({
  theme: z.object({
    preset: z.string(),
    base: z.string().optional(),
    overrides: z.record(z.string(), z.string())
  }),
  pages: z.array(ZPublicApiSitePageSummaryResponse)
});

export const ZPublicApiSitePageResponse = ZPublicApiSitePageSummaryResponse.extend({
  seo: z.record(z.string(), z.unknown()),
  document: z
    .object({
      version: z.number(),
      sections: z.array(ZPublicApiSiteSectionResponse)
    })
    .describe('The working copy of the page, which is not live until a person publishes it'),
  blockItems: z.record(z.string(), z.array(z.string().uuid())).describe('Picked course ids by course-grid block id')
});

export const ZPublicApiSiteDraftSavedResponse = z.object({
  pageId: z.string().uuid(),
  draftVersion: z.number(),
  updatedAt: z.string()
});

export const ZPublicApiSiteBlocksInsertedResponse = ZPublicApiSiteDraftSavedResponse.extend({
  blockIds: z.array(z.string()).describe('Ids of the new blocks, in the order they were sent')
});

export const ZPublicApiSiteThemeResponse = z.object({
  theme: ZPublicApiSitePagesResponse.shape.theme
});

export const ZPublicApiSiteChromeResponse = z.object({
  chrome: ZSiteChrome.describe(
    'The working header, announcement, footer, cookie banner, floating contact, profile and posts'
  )
});

const ZPublicApiSiteCheckResponse = z.object({
  code: z.enum(SITE_PUBLISH_CHECK_CODES),
  pageId: z.string().uuid().nullable().describe('The page the problem is on; null for the chrome or the whole site'),
  blockId: z.string().nullable().describe('The block the problem is in, when there is one'),
  detail: z
    .string()
    .nullable()
    .describe('The broken link value, block type, theme preset or item title, when there is one')
});

export const ZPublicApiSiteChecksResponse = z.object({
  errors: z.array(ZPublicApiSiteCheckResponse).describe('Problems that block publishing'),
  warnings: z.array(ZPublicApiSiteCheckResponse).describe('Problems worth fixing that do not block publishing')
});
