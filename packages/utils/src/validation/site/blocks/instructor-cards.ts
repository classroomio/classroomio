import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteHeadline, ZSiteLabel } from '../shared';

export const ZSiteInstructorCardsBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  source: z.enum(['all', 'featured']).default('all'),
  limit: z.number().int().min(1).max(12).default(3)
});
export type TSiteInstructorCardsBlockProps = z.infer<typeof ZSiteInstructorCardsBlockProps>;

export const siteInstructorCardsBlock = defineSiteBlock({
  key: 'instructor-cards',
  category: 'academy',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteInstructorCardsBlockProps
});
