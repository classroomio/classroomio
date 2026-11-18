import * as z from 'zod';

import { defineSiteBlock } from '../definition';

export const SITE_EMBED_CODE_MAX_LENGTH = 5000;

export const ZSiteEmbedBlockProps = z.object({
  code: z.string().max(SITE_EMBED_CODE_MAX_LENGTH).default(''),
  height: z.number().int().min(100).max(1200).default(400)
});
export type TSiteEmbedBlockProps = z.infer<typeof ZSiteEmbedBlockProps>;

export const siteEmbedBlock = defineSiteBlock({
  key: 'embed',
  category: 'marketing',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteEmbedBlockProps
});
