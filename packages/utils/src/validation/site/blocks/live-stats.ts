import * as z from 'zod';

import { defineSiteBlock } from '../definition';

export const SITE_LIVE_STAT_METRICS = ['learners', 'courses', 'certificates', 'rating'] as const;

export const ZSiteLiveStatsBlockProps = z.object({
  metrics: z.array(z.enum(SITE_LIVE_STAT_METRICS)).max(SITE_LIVE_STAT_METRICS.length).default(['learners', 'courses'])
});
export type TSiteLiveStatsBlockProps = z.infer<typeof ZSiteLiveStatsBlockProps>;

export const siteLiveStatsBlock = defineSiteBlock({
  key: 'live-stats',
  category: 'academy',
  plan: 'basic',
  variants: ['row', 'cards'],
  propsSchema: ZSiteLiveStatsBlockProps
});
