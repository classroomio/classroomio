import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteAlign, ZSiteRichHtml } from '../shared';

export const ZSiteRichTextBlockProps = z.object({
  html: ZSiteRichHtml.default(''),
  align: ZSiteAlign.default('left')
});
export type TSiteRichTextBlockProps = z.infer<typeof ZSiteRichTextBlockProps>;

export const siteRichTextBlock = defineSiteBlock({
  key: 'rich-text',
  category: 'basic',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteRichTextBlockProps
});
