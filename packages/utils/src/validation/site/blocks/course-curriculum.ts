import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const ZSiteCourseCurriculumBlockProps = z.object({
  title: ZSiteLabel.optional(),
  expandFirst: z.boolean().default(true)
});
export type TSiteCourseCurriculumBlockProps = z.infer<typeof ZSiteCourseCurriculumBlockProps>;

export const siteCourseCurriculumBlock = defineSiteBlock({
  key: 'course-curriculum',
  category: 'course-template',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCourseCurriculumBlockProps
});
