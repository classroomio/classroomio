import * as z from 'zod';

import { COURSE_TYPE_VALUES } from '../../constants/course-type';
import { ZSlug } from '../shared/slug';

export const SITE_DATA_SOURCES = ['all', 'featured', 'tag', 'type', 'picked'] as const;
export const SITE_COURSE_SORTS = ['featured', 'newest', 'title', 'price'] as const;
export const SITE_COURSE_CARD_FIELDS = [
  'image',
  'tag',
  'description',
  'duration',
  'chips',
  'level',
  'price',
  'rating'
] as const;

export const SITE_DATA_LIMIT_MAX = 24;
export const SITE_PICKED_ITEMS_MAX = 24;

const SITE_COURSE_QUERY_DEFAULT_FIELDS: (typeof SITE_COURSE_CARD_FIELDS)[number][] = ['image', 'tag', 'description'];

export const ZSiteCourseQuery = z
  .object({
    source: z.enum(SITE_DATA_SOURCES).default('all'),
    tag: ZSlug.optional(),
    type: z.enum(COURSE_TYPE_VALUES).optional(),
    sort: z.enum(SITE_COURSE_SORTS).default('featured'),
    limit: z.number().int().min(1).max(SITE_DATA_LIMIT_MAX).default(6),
    fields: z
      .array(z.enum(SITE_COURSE_CARD_FIELDS))
      .max(SITE_COURSE_CARD_FIELDS.length)
      .default(SITE_COURSE_QUERY_DEFAULT_FIELDS)
  })
  .superRefine((query, ctx) => {
    if (query.source === 'tag' && !query.tag) {
      ctx.addIssue({ code: 'custom', path: ['tag'], message: 'Tag is required when the source is tag' });
    }

    if (query.source === 'type' && !query.type) {
      ctx.addIssue({ code: 'custom', path: ['type'], message: 'Type is required when the source is type' });
    }
  });
export type TSiteCourseQuery = z.infer<typeof ZSiteCourseQuery>;
