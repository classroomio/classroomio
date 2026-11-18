import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const SITE_CATALOG_FILTERS = ['search', 'type', 'pricing', 'tag'] as const;

export const ZSiteCourseCatalogBlockProps = z.object({
  filters: z
    .array(z.enum(SITE_CATALOG_FILTERS))
    .max(SITE_CATALOG_FILTERS.length)
    .default([...SITE_CATALOG_FILTERS]),
  pageSize: z.number().int().min(6).max(48).default(12),
  ctaLabel: ZSiteLabel.optional(),
  emptyMessage: ZSiteLabel.optional()
});
export type TSiteCourseCatalogBlockProps = z.infer<typeof ZSiteCourseCatalogBlockProps>;

export const siteCourseCatalogBlock = defineSiteBlock({
  key: 'course-catalog',
  category: 'academy',
  plan: 'basic',
  variants: ['grid', 'list'],
  propsSchema: ZSiteCourseCatalogBlockProps
});
