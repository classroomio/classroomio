import * as z from 'zod';

import { isAllowedHref } from '../shared/safe-href';
import { ZSiteLink } from './link';
import { SITE_RICH_TEXT_MAX_LENGTH } from './rich-text';

export const SITE_ALIGNMENTS = ['left', 'center', 'right'] as const;
export const ZSiteAlign = z.enum(SITE_ALIGNMENTS);

export const ZSiteItemId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

export const ZSiteLabel = z.string().max(120);
export const ZSiteHeadline = z.string().max(400);
export const ZSiteParagraph = z.string().max(2000);
export const ZSiteRichHtml = z.string().max(SITE_RICH_TEXT_MAX_LENGTH);

export const ZSiteMediaUrl = z
  .string()
  .max(2048)
  .refine((value) => isAllowedHref(value) && !value.startsWith('//') && /^(https:\/\/|\/)/i.test(value.trim()), {
    message: 'Media URL must be an https or root-relative URL'
  });

export const ZSiteImage = z.object({
  url: ZSiteMediaUrl,
  assetId: z.uuid().optional(),
  alt: z.string().max(300).default('')
});
export type TSiteImage = z.infer<typeof ZSiteImage>;

export const ZSiteIconName = z.string().regex(/^[a-z0-9-]{1,40}$/);

export const SITE_BUTTON_VARIANTS = ['primary', 'secondary', 'tertiary', 'accent', 'light', 'dark'] as const;

export const ZSiteButton = z.object({
  id: ZSiteItemId,
  label: ZSiteLabel.min(1),
  link: ZSiteLink,
  variant: z.enum(SITE_BUTTON_VARIANTS).default('primary'),
  icon: ZSiteIconName.optional()
});
export type TSiteButton = z.infer<typeof ZSiteButton>;

export const ZSiteButtons = z.array(ZSiteButton).max(4).default([]);

export const ZSiteRatio = z.enum(['16/9', '4/3', '1/1', '3/2', 'auto']);

export const ZSiteColumnCount = z.union([z.literal(2), z.literal(3), z.literal(4)]);
