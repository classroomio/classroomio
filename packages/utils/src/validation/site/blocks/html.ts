import * as z from 'zod';

import { defineSiteBlock } from '../definition';

export const SITE_HTML_BLOCK_MAX_LENGTH = 100_000;

export const ZSiteHtmlBlockProps = z.object({
  html: z.string().max(SITE_HTML_BLOCK_MAX_LENGTH).default(''),
  height: z.number().int().min(50).max(2000).default(400)
});
export type TSiteHtmlBlockProps = z.infer<typeof ZSiteHtmlBlockProps>;

export const siteHtmlBlock = defineSiteBlock({
  key: 'html',
  category: 'marketing',
  plan: 'paid',
  variants: [],
  propsSchema: ZSiteHtmlBlockProps
});
