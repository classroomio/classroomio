import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteAlign, ZSiteLabel } from '../shared';

export const ZSiteEyebrowBlockProps = z.object({
  text: ZSiteLabel.optional(),
  tone: z.enum(['default', 'accent', 'dark']).default('default'),
  align: ZSiteAlign.default('left')
});
export type TSiteEyebrowBlockProps = z.infer<typeof ZSiteEyebrowBlockProps>;

export const siteEyebrowBlock = defineSiteBlock({
  key: 'eyebrow',
  category: 'basic',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteEyebrowBlockProps
});
