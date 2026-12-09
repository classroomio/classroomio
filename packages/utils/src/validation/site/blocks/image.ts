import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLink } from '../link';
import { ZSiteImage, ZSiteLabel, ZSiteRatio } from '../shared';

export const SITE_IMAGE_FRAMES = ['none', 'window', 'glow', 'tilt'] as const;

export const ZSiteImageBlockProps = z.object({
  image: ZSiteImage.optional(),
  ratio: ZSiteRatio.default('16/9'),
  caption: ZSiteLabel.optional(),
  link: ZSiteLink.optional(),
  frame: z.enum(SITE_IMAGE_FRAMES).optional()
});
export type TSiteImageBlockProps = z.infer<typeof ZSiteImageBlockProps>;

export const siteImageBlock = defineSiteBlock({
  key: 'image',
  category: 'basic',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteImageBlockProps
});
