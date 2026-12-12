import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLink } from '../link';
import { ZSiteLabel } from '../shared';

export const ZSiteAnnouncementBlockProps = z.object({
  badge: ZSiteLabel.optional(),
  text: ZSiteLabel.optional(),
  linkLabel: ZSiteLabel.optional(),
  link: ZSiteLink.optional(),
  tone: z.enum(['dark', 'accent', 'light']).default('dark')
});
export type TSiteAnnouncementBlockProps = z.infer<typeof ZSiteAnnouncementBlockProps>;

export const siteAnnouncementBlock = defineSiteBlock({
  key: 'announcement',
  category: 'marketing',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteAnnouncementBlockProps
});
