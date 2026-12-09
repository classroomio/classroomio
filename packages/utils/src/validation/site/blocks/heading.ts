import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteAlign, ZSiteHeadline, ZSiteLabel, ZSiteParagraph } from '../shared';

export const SITE_HEADING_SIZES = ['md', 'lg', 'xl', '2xl', '3xl'] as const;
export const SITE_HEADING_EFFECTS = ['none', 'gradient'] as const;

export const ZSiteHeadingBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  subtitle: ZSiteParagraph.optional(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  size: z.enum(SITE_HEADING_SIZES).default('lg'),
  align: ZSiteAlign.default('left'),
  effect: z.enum(SITE_HEADING_EFFECTS).optional()
});
export type TSiteHeadingBlockProps = z.infer<typeof ZSiteHeadingBlockProps>;

export const siteHeadingBlock = defineSiteBlock({
  key: 'heading',
  category: 'basic',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteHeadingBlockProps
});
