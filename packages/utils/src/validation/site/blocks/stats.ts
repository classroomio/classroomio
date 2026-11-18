import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteItemId, ZSiteLabel } from '../shared';

export const ZSiteStatsItem = z.object({
  id: ZSiteItemId,
  value: ZSiteLabel,
  label: ZSiteLabel
});

export const ZSiteStatsBlockProps = z.object({
  items: z.array(ZSiteStatsItem).max(8).default([])
});
export type TSiteStatsBlockProps = z.infer<typeof ZSiteStatsBlockProps>;

export const siteStatsBlock = defineSiteBlock({
  key: 'stats',
  category: 'marketing',
  plan: 'basic',
  variants: ['row', 'cards'],
  propsSchema: ZSiteStatsBlockProps
});
