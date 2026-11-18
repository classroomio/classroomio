import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteImage, ZSiteItemId, ZSiteLabel } from '../shared';

export const ZSiteLogoStripItem = z.object({
  id: ZSiteItemId,
  name: ZSiteLabel,
  image: ZSiteImage.optional()
});

export const ZSiteLogoStripBlockProps = z.object({
  title: ZSiteLabel.optional(),
  items: z.array(ZSiteLogoStripItem).max(24).default([]),
  marquee: z.boolean().default(false),
  speed: z.enum(['slow', 'normal', 'fast']).default('normal'),
  grayscale: z.boolean().default(true)
});
export type TSiteLogoStripBlockProps = z.infer<typeof ZSiteLogoStripBlockProps>;

export const siteLogoStripBlock = defineSiteBlock({
  key: 'logo-strip',
  category: 'marketing',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteLogoStripBlockProps
});
