import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const ZSiteCourseReviewsSectionBlockProps = z.object({
  title: ZSiteLabel.optional(),
  limit: z.number().int().min(1).max(24).default(6)
});
export type TSiteCourseReviewsSectionBlockProps = z.infer<typeof ZSiteCourseReviewsSectionBlockProps>;

export const siteCourseReviewsSectionBlock = defineSiteBlock({
  key: 'course-reviews-section',
  category: 'course-template',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCourseReviewsSectionBlockProps
});
