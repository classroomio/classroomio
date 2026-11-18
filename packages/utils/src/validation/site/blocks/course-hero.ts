import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const ZSiteCourseHeroBlockProps = z.object({
  showBreadcrumb: z.boolean().default(true),
  showFacts: z.boolean().default(true),
  ctaLabel: ZSiteLabel.optional()
});
export type TSiteCourseHeroBlockProps = z.infer<typeof ZSiteCourseHeroBlockProps>;

export const siteCourseHeroBlock = defineSiteBlock({
  key: 'course-hero',
  category: 'course-template',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCourseHeroBlockProps
});
