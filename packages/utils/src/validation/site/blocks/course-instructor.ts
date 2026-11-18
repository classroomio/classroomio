import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const ZSiteCourseInstructorBlockProps = z.object({
  title: ZSiteLabel.optional()
});
export type TSiteCourseInstructorBlockProps = z.infer<typeof ZSiteCourseInstructorBlockProps>;

export const siteCourseInstructorBlock = defineSiteBlock({
  key: 'course-instructor',
  category: 'course-template',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCourseInstructorBlockProps
});
