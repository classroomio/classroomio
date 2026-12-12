import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteHeadline, ZSiteLabel } from '../shared';

export const ZSiteComparisonColumn = z.object({
  heading: ZSiteLabel.optional(),
  points: z.array(ZSiteLabel).max(12).default([])
});

export const ZSiteComparisonBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  left: ZSiteComparisonColumn.prefault({}),
  right: ZSiteComparisonColumn.prefault({})
});
export type TSiteComparisonBlockProps = z.infer<typeof ZSiteComparisonBlockProps>;

export const siteComparisonBlock = defineSiteBlock({
  key: 'comparison',
  category: 'marketing',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteComparisonBlockProps
});
