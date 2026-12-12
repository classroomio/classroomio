import * as z from 'zod';

import { SITE_PAGE_ACCESS_VALUES } from '../../constants/site';
import {
  SITE_BLOCK_TYPES,
  SITE_PICKED_ITEMS_MAX,
  SITE_SECTION_ANIMATIONS,
  SITE_SECTION_BACKGROUNDS,
  SITE_SECTION_DECORATIONS,
  SITE_SECTION_SPACING,
  SITE_SECTION_WIDTHS,
  ZSiteBlockStyle,
  ZSiteChrome,
  ZSiteItemId,
  ZSitePageSeo,
  ZSitePageSettings,
  ZSiteTheme
} from '../site';

export const PUBLIC_API_SITE_INSERT_BLOCKS_MAX = 20;

const atLeastOneField = (value: object) => Object.keys(value).length > 0;

const hasPageSetting = (value: object) => Object.keys(value).some((key) => key !== 'createRedirect');

export const ZPublicApiSitePageParam = z.object({
  pageId: z.uuid()
});
export type TPublicApiSitePageParam = z.infer<typeof ZPublicApiSitePageParam>;

export const ZPublicApiSiteBlockParam = ZPublicApiSitePageParam.extend({
  blockId: ZSiteItemId
});
export type TPublicApiSiteBlockParam = z.infer<typeof ZPublicApiSiteBlockParam>;

export const ZPublicApiCreateSitePage = z.object({
  title: ZSitePageSettings.shape.title.describe('Page title shown in the page list and used as the SEO title fallback'),
  slug: ZSitePageSettings.shape.slug.describe(
    'Lowercase path segments separated by /, unique on the site, for example about or bootcamps/data-analysis'
  ),
  seo: ZSitePageSeo.pick({ title: true, description: true, noindex: true }).optional(),
  showInNav: z.boolean().optional().describe('Show the page in the site navigation; defaults to false')
});
export type TPublicApiCreateSitePage = z.infer<typeof ZPublicApiCreateSitePage>;

export const ZPublicApiUpdateSitePage = z
  .object({
    title: ZPublicApiCreateSitePage.shape.title.optional(),
    slug: ZPublicApiCreateSitePage.shape.slug
      .optional()
      .describe('New path of a custom page, unique on the site; system pages keep their slug'),
    seo: ZSitePageSeo.optional().describe(
      "Replaces the page's whole SEO settings, so send every field to keep; the current ones are in the page's seo"
    ),
    showInNav: z.boolean().optional().describe('true adds a link to the page in the site header, false removes it'),
    access: z
      .enum(SITE_PAGE_ACCESS_VALUES)
      .optional()
      .describe('learners limits the page to signed-in learners (paid plan); the home page must stay public'),
    createRedirect: z
      .boolean()
      .optional()
      .describe('When the slug changes, redirect the old path to the new one; defaults to false')
  })
  .refine(hasPageSetting, { message: 'At least one page setting is required' });
export type TPublicApiUpdateSitePage = z.infer<typeof ZPublicApiUpdateSitePage>;

const siteBlockStyle = ZSiteBlockStyle.describe('Optional per-block overrides of the section style');

export const ZPublicApiSiteBlockInput = z.object({
  type: z.enum(SITE_BLOCK_TYPES).describe('Block type key from the block catalog'),
  variant: z.string().max(40).optional().describe('Layout variant listed for the type; omit for the default layout'),
  props: z
    .record(z.string(), z.unknown())
    .default({})
    .describe('Block props from the catalog; omitted props use the block defaults and item ids are generated'),
  style: siteBlockStyle.optional(),
  courseIds: z
    .array(z.uuid())
    .max(SITE_PICKED_ITEMS_MAX)
    .optional()
    .describe('Course-grid blocks only: the hand-picked courses of a picked query, all from this organization')
});
export type TPublicApiSiteBlockInput = z.infer<typeof ZPublicApiSiteBlockInput>;

const ZPublicApiSiteSectionPosition = z.object({
  kind: z.literal('section'),
  index: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Position among the page sections, 0 for the top; defaults to the end'),
  background: z.enum(SITE_SECTION_BACKGROUNDS).optional().describe('Section background; defaults to none'),
  paddingY: z.enum(SITE_SECTION_SPACING).optional().describe('Vertical padding on desktop; defaults to lg'),
  width: z.enum(SITE_SECTION_WIDTHS).optional().describe('Section width; defaults to contained'),
  animation: z
    .enum(SITE_SECTION_ANIMATIONS)
    .optional()
    .describe('Entrance animation on the live site; defaults to none'),
  decoration: z
    .enum(SITE_SECTION_DECORATIONS)
    .optional()
    .describe('Background decoration drawn behind the section content; defaults to none')
});

const ZPublicApiSiteColumnPosition = z.object({
  kind: z.literal('column'),
  columnId: ZSiteItemId.describe('Id of a column in the page, from get_site_page'),
  index: z.number().int().min(0).optional().describe('Position inside the column; defaults to the end')
});

export const ZPublicApiSitePosition = z.discriminatedUnion('kind', [
  ZPublicApiSiteSectionPosition,
  ZPublicApiSiteColumnPosition
]);
export type TPublicApiSitePosition = z.infer<typeof ZPublicApiSitePosition>;

export const ZPublicApiInsertSiteBlocks = z.object({
  blocks: z.array(ZPublicApiSiteBlockInput).min(1).max(PUBLIC_API_SITE_INSERT_BLOCKS_MAX),
  position: ZPublicApiSitePosition.default({ kind: 'section' }).describe(
    'section wraps each block in its own new section; column inserts into an existing column'
  )
});
export type TPublicApiInsertSiteBlocks = z.infer<typeof ZPublicApiInsertSiteBlocks>;

export const ZPublicApiUpdateSiteBlock = z
  .object({
    props: z
      .record(z.string(), z.unknown().nullable())
      .optional()
      .describe('Props to change; each key replaces that prop whole and null removes it, other props stay'),
    variant: z.string().max(40).optional(),
    style: siteBlockStyle.optional(),
    courseIds: ZPublicApiSiteBlockInput.shape.courseIds
  })
  .refine(atLeastOneField, { message: 'At least one field is required' });
export type TPublicApiUpdateSiteBlock = z.infer<typeof ZPublicApiUpdateSiteBlock>;

export const ZPublicApiSetSiteTheme = ZSiteTheme.describe(
  'A preset, or custom with an optional base preset and token overrides; overrides and non-free presets need a paid plan'
);
export type TPublicApiSetSiteTheme = z.infer<typeof ZPublicApiSetSiteTheme>;

export const ZPublicApiSetSiteChrome = ZSiteChrome.describe(
  'The whole chrome: header, announcement, footer, cookie banner, floating contact, profile and posts; omitted parts are reset'
);
export type TPublicApiSetSiteChrome = z.infer<typeof ZPublicApiSetSiteChrome>;
