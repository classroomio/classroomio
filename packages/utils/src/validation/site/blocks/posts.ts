import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { SITE_DATA_LIMIT_MAX } from '../data-query';
import { ZSlug } from '../../shared/slug';
import { ZSiteHeadline, ZSiteLabel } from '../shared';

export const SITE_POST_SOURCES = ['latest', 'tag', 'picked'] as const;
export const SITE_POST_SORTS = ['newest', 'title'] as const;
export const SITE_POST_CARD_FIELDS = ['cover', 'excerpt', 'readTime', 'author', 'date'] as const;

export const ZSitePostQuery = z
  .object({
    source: z.enum(SITE_POST_SOURCES).default('latest'),
    tag: ZSlug.optional(),
    sort: z.enum(SITE_POST_SORTS).default('newest'),
    limit: z.number().int().min(1).max(SITE_DATA_LIMIT_MAX).default(3),
    fields: z.array(z.enum(SITE_POST_CARD_FIELDS)).max(SITE_POST_CARD_FIELDS.length).default(['cover', 'excerpt'])
  })
  .superRefine((query, ctx) => {
    if (query.source === 'tag' && !query.tag) {
      ctx.addIssue({ code: 'custom', path: ['tag'], message: 'Tag is required when the source is tag' });
    }
  });

export const ZSitePostsBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  query: ZSitePostQuery.prefault({})
});
export type TSitePostsBlockProps = z.infer<typeof ZSitePostsBlockProps>;

export const sitePostsBlock = defineSiteBlock({
  key: 'posts',
  category: 'academy',
  plan: 'paid',
  variants: ['cards', 'joined', 'list'],
  propsSchema: ZSitePostsBlockProps
});
