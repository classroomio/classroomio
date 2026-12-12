import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteHeadline, ZSiteImage, ZSiteItemId, ZSiteLabel, ZSiteMediaUrl, ZSiteParagraph } from '../shared';

export const SITE_TESTIMONIAL_SOURCES = ['manual', 'reviews'] as const;

export const ZSiteTestimonialItem = z.object({
  id: ZSiteItemId,
  name: ZSiteLabel,
  role: ZSiteLabel.optional(),
  text: ZSiteParagraph,
  avatar: ZSiteImage.optional(),
  postUrl: ZSiteMediaUrl.optional()
});

export const ZSiteTestimonialsBlockProps = z.object({
  eyebrow: ZSiteLabel.optional(),
  title: ZSiteHeadline.optional(),
  source: z.enum(SITE_TESTIMONIAL_SOURCES).default('manual'),
  limit: z.number().int().min(1).max(12).default(3),
  items: z.array(ZSiteTestimonialItem).max(24).default([])
});
export type TSiteTestimonialsBlockProps = z.infer<typeof ZSiteTestimonialsBlockProps>;

export const siteTestimonialsBlock = defineSiteBlock({
  key: 'testimonials',
  category: 'marketing',
  plan: 'basic',
  variants: ['cards', 'wall', 'carousel', 'single', 'social'],
  propsSchema: ZSiteTestimonialsBlockProps
});
