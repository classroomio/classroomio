import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteButtons, ZSiteHeadline, ZSiteImage, ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const SITE_HERO_VARIANTS = ['split', 'centered', 'image'] as const;
export const SITE_HERO_STATS_MAX = 4;

export const ZSiteHeroStat = z.object({
  id: ZSiteItemId,
  value: ZSiteLabel,
  label: ZSiteLabel
});

export const ZSiteHeroBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  text: ZSiteParagraph.optional(),
  image: ZSiteImage.optional(),
  buttons: ZSiteButtons,
  stats: z.array(ZSiteHeroStat).max(SITE_HERO_STATS_MAX).default([])
});
export type TSiteHeroBlockProps = z.infer<typeof ZSiteHeroBlockProps>;

export const siteHeroBlock = defineSiteBlock({
  key: 'hero',
  category: 'marketing',
  plan: 'basic',
  variants: SITE_HERO_VARIANTS,
  propsSchema: ZSiteHeroBlockProps
});
