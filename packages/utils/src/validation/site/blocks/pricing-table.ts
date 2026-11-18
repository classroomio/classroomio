import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteButton, ZSiteHeadline, ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const ZSitePricingPlan = z.object({
  id: ZSiteItemId,
  name: ZSiteLabel,
  price: ZSiteLabel,
  period: ZSiteLabel.optional(),
  highlight: z.boolean().default(false),
  features: z.array(ZSiteLabel).max(16).default([]),
  button: ZSiteButton.optional()
});

export const ZSitePricingTableBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  subtitle: ZSiteParagraph.optional(),
  plans: z.array(ZSitePricingPlan).max(4).default([])
});
export type TSitePricingTableBlockProps = z.infer<typeof ZSitePricingTableBlockProps>;

export const sitePricingTableBlock = defineSiteBlock({
  key: 'pricing-table',
  category: 'marketing',
  plan: 'basic',
  variants: [],
  propsSchema: ZSitePricingTableBlockProps
});
