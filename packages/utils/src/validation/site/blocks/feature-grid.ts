import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLink } from '../link';
import { ZSiteColumnCount, ZSiteHeadline, ZSiteIconName, ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const ZSiteFeatureGridItem = z.object({
  id: ZSiteItemId,
  icon: ZSiteIconName.optional(),
  title: ZSiteLabel.optional(),
  text: ZSiteParagraph.optional(),
  link: ZSiteLink.optional()
});

export const ZSiteFeatureGridBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  subtitle: ZSiteParagraph.optional(),
  columns: ZSiteColumnCount.default(3),
  items: z.array(ZSiteFeatureGridItem).max(12).default([])
});
export type TSiteFeatureGridBlockProps = z.infer<typeof ZSiteFeatureGridBlockProps>;

export const siteFeatureGridBlock = defineSiteBlock({
  key: 'feature-grid',
  category: 'marketing',
  plan: 'basic',
  variants: ['cards', 'plain'],
  propsSchema: ZSiteFeatureGridBlockProps
});
