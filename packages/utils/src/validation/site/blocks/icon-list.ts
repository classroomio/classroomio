import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteIconName, ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const ZSiteIconListItem = z.object({
  id: ZSiteItemId,
  icon: ZSiteIconName.optional(),
  title: ZSiteLabel.optional(),
  text: ZSiteParagraph.optional()
});

export const ZSiteIconListBlockProps = z.object({
  columns: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  items: z.array(ZSiteIconListItem).max(24).default([])
});
export type TSiteIconListBlockProps = z.infer<typeof ZSiteIconListBlockProps>;

export const siteIconListBlock = defineSiteBlock({
  key: 'icon-list',
  category: 'basic',
  plan: 'basic',
  variants: ['plain', 'cards', 'checks'],
  propsSchema: ZSiteIconListBlockProps
});
