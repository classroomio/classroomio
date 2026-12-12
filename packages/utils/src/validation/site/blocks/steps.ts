import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteHeadline, ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const ZSiteStepsItem = z.object({
  id: ZSiteItemId,
  title: ZSiteLabel.optional(),
  text: ZSiteParagraph.optional()
});

export const ZSiteStepsBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  subtitle: ZSiteParagraph.optional(),
  items: z.array(ZSiteStepsItem).max(10).default([])
});
export type TSiteStepsBlockProps = z.infer<typeof ZSiteStepsBlockProps>;

export const siteStepsBlock = defineSiteBlock({
  key: 'steps',
  category: 'marketing',
  plan: 'basic',
  variants: ['horizontal', 'vertical'],
  propsSchema: ZSiteStepsBlockProps
});
