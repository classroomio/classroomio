import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteAlign, ZSiteButtons, ZSiteHeadline, ZSiteParagraph } from '../shared';

export const ZSiteCtaBandBlockProps = z.object({
  title: ZSiteHeadline.optional(),
  text: ZSiteParagraph.optional(),
  buttons: ZSiteButtons,
  align: ZSiteAlign.default('center'),
  tone: z.enum(['accent', 'dark', 'surface']).default('accent')
});
export type TSiteCtaBandBlockProps = z.infer<typeof ZSiteCtaBandBlockProps>;

export const siteCtaBandBlock = defineSiteBlock({
  key: 'cta-band',
  category: 'marketing',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteCtaBandBlockProps
});
