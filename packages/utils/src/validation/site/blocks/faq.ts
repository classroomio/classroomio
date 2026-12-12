import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteHeadline, ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const ZSiteFaqItem = z.object({
  id: ZSiteItemId,
  question: ZSiteLabel,
  answer: ZSiteParagraph,
  group: ZSiteLabel.optional()
});

export const ZSiteFaqBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  subtitle: ZSiteParagraph.optional(),
  allowMultiple: z.boolean().default(false),
  items: z.array(ZSiteFaqItem).max(50).default([])
});
export type TSiteFaqBlockProps = z.infer<typeof ZSiteFaqBlockProps>;

export const siteFaqBlock = defineSiteBlock({
  key: 'faq',
  category: 'marketing',
  plan: 'basic',
  variants: ['stack', 'split'],
  propsSchema: ZSiteFaqBlockProps
});
