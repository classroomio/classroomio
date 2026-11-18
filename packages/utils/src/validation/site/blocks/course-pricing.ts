import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const ZSiteCoursePricingBlockProps = z.object({
  ctaLabel: ZSiteLabel.optional(),
  showDiscount: z.boolean().default(true)
});
export type TSiteCoursePricingBlockProps = z.infer<typeof ZSiteCoursePricingBlockProps>;

export const siteCoursePricingBlock = defineSiteBlock({
  key: 'course-pricing',
  category: 'course-template',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCoursePricingBlockProps
});
