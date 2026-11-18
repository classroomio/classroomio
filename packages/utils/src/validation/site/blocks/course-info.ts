import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const SITE_COURSE_INFO_SECTIONS = ['description', 'certificate'] as const;

export const ZSiteCourseInfoBlockProps = z.object({
  section: z.enum(SITE_COURSE_INFO_SECTIONS).default('description'),
  title: ZSiteLabel.optional()
});
export type TSiteCourseInfoBlockProps = z.infer<typeof ZSiteCourseInfoBlockProps>;

export const siteCourseInfoBlock = defineSiteBlock({
  key: 'course-info',
  category: 'course-template',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCourseInfoBlockProps
});
