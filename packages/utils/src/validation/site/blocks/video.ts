import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteImage, ZSiteLabel, ZSiteMediaUrl } from '../shared';

export const ZSiteVideoBlockProps = z.object({
  url: ZSiteMediaUrl.optional(),
  assetId: z.uuid().optional(),
  poster: ZSiteImage.optional(),
  ratio: z.enum(['16/9', '4/3']).default('16/9'),
  caption: ZSiteLabel.optional()
});
export type TSiteVideoBlockProps = z.infer<typeof ZSiteVideoBlockProps>;

export const siteVideoBlock = defineSiteBlock({
  key: 'video',
  category: 'basic',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteVideoBlockProps
});
