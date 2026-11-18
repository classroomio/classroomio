import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteCourseQuery } from '../data-query';
import { ZSiteHeadline, ZSiteLabel, ZSiteParagraph } from '../shared';

export const ZSiteCourseGridBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  subtitle: ZSiteParagraph.optional(),
  query: ZSiteCourseQuery.prefault({}),
  ctaLabel: ZSiteLabel.optional(),
  emptyMessage: ZSiteLabel.optional()
});
export type TSiteCourseGridBlockProps = z.infer<typeof ZSiteCourseGridBlockProps>;

export const siteCourseGridBlock = defineSiteBlock({
  key: 'course-grid',
  category: 'academy',
  plan: 'basic',
  variants: ['grid', 'list', 'carousel'],
  propsSchema: ZSiteCourseGridBlockProps
});
