import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteAlign, ZSiteButton } from '../shared';

export const ZSiteButtonGroupBlockProps = z.object({
  items: z.array(ZSiteButton).max(6).default([]),
  align: ZSiteAlign.default('left')
});
export type TSiteButtonGroupBlockProps = z.infer<typeof ZSiteButtonGroupBlockProps>;

export const siteButtonGroupBlock = defineSiteBlock({
  key: 'button-group',
  category: 'basic',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteButtonGroupBlockProps
});
