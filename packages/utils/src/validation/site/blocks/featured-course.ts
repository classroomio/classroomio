import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZCourseSlug } from '../../shared/slug';
import { ZSiteLabel } from '../shared';

export const ZSiteFeaturedCourseBlockProps = z.object({
  courseSlug: ZCourseSlug.optional(),
  label: ZSiteLabel.optional(),
  ctaLabel: ZSiteLabel.optional()
});
export type TSiteFeaturedCourseBlockProps = z.infer<typeof ZSiteFeaturedCourseBlockProps>;

export const siteFeaturedCourseBlock = defineSiteBlock({
  key: 'featured-course',
  category: 'academy',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteFeaturedCourseBlockProps
});
