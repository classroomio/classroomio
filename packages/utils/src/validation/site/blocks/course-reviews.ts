import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZCourseSlug } from '../../shared/slug';
import { ZSiteHeadline } from '../shared';

export const ZSiteCourseReviewsBlockProps = z.object({
  title: ZSiteHeadline.optional(),
  courseSlug: ZCourseSlug.optional(),
  limit: z.number().int().min(1).max(12).default(3)
});
export type TSiteCourseReviewsBlockProps = z.infer<typeof ZSiteCourseReviewsBlockProps>;

export const siteCourseReviewsBlock = defineSiteBlock({
  key: 'course-reviews',
  category: 'academy',
  plan: 'basic',
  variants: ['cards', 'wall'],
  propsSchema: ZSiteCourseReviewsBlockProps
});
