import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const SITE_COURSE_CHIP_FIELDS = ['skills', 'requirements', 'goals'] as const;

export const ZSiteCourseChipsBlockProps = z.object({
  field: z.enum(SITE_COURSE_CHIP_FIELDS).default('skills'),
  title: ZSiteLabel.optional()
});
export type TSiteCourseChipsBlockProps = z.infer<typeof ZSiteCourseChipsBlockProps>;

export const siteCourseChipsBlock = defineSiteBlock({
  key: 'course-chips',
  category: 'course-template',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCourseChipsBlockProps
});
