import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLink } from '../link';
import { ZSiteHeadline, ZSiteIconName, ZSiteImage, ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const SITE_BENTO_SPANS = [1, 2, 3] as const;
export const SITE_BENTO_ITEMS_MAX = 12;

export const ZSiteBentoItem = z.object({
  id: ZSiteItemId,
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteLabel.optional(),
  text: ZSiteParagraph.optional(),
  icon: ZSiteIconName.optional(),
  image: ZSiteImage.optional(),
  link: ZSiteLink.optional(),
  span: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  tall: z.boolean().default(false)
});
export type TSiteBentoItem = z.infer<typeof ZSiteBentoItem>;

export const ZSiteBentoBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  subtitle: ZSiteParagraph.optional(),
  items: z.array(ZSiteBentoItem).max(SITE_BENTO_ITEMS_MAX).default([])
});
export type TSiteBentoBlockProps = z.infer<typeof ZSiteBentoBlockProps>;

export const siteBentoBlock = defineSiteBlock({
  key: 'bento',
  category: 'marketing',
  plan: 'basic',
  variants: ['cards', 'glass'],
  propsSchema: ZSiteBentoBlockProps
});
