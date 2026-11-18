import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteHeadline, ZSiteImage, ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const ZSiteTeamMember = z.object({
  id: ZSiteItemId,
  name: ZSiteLabel,
  role: ZSiteLabel.optional(),
  bio: ZSiteParagraph.optional(),
  avatar: ZSiteImage.optional()
});

export const ZSiteTeamBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  members: z.array(ZSiteTeamMember).max(24).default([])
});
export type TSiteTeamBlockProps = z.infer<typeof ZSiteTeamBlockProps>;

export const siteTeamBlock = defineSiteBlock({
  key: 'team',
  category: 'marketing',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteTeamBlockProps
});
