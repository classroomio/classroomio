import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const SITE_COURSE_GLANCE_FACTS = ['type', 'level', 'duration', 'lessons', 'students', 'certificate'] as const;

export const ZSiteCourseGlanceBlockProps = z.object({
  sticky: z.boolean().default(true),
  facts: z
    .array(z.enum(SITE_COURSE_GLANCE_FACTS))
    .max(SITE_COURSE_GLANCE_FACTS.length)
    .default(['type', 'duration', 'lessons']),
  ctaLabel: ZSiteLabel.optional()
});
export type TSiteCourseGlanceBlockProps = z.infer<typeof ZSiteCourseGlanceBlockProps>;

export const siteCourseGlanceBlock = defineSiteBlock({
  key: 'course-glance',
  category: 'course-template',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCourseGlanceBlockProps
});
