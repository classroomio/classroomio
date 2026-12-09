import * as z from 'zod';

import { ZSiteImage, ZSiteItemId } from './shared';

export const SITE_BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const;
export type TSiteBreakpoint = (typeof SITE_BREAKPOINTS)[number];

export const SITE_SECTION_BACKGROUNDS = ['none', 'surface', 'accent', 'dark'] as const;
export const SITE_SECTION_SPACING = ['none', 'sm', 'md', 'lg', 'xl'] as const;
export const SITE_SECTION_WIDTHS = ['contained', 'wide', 'full'] as const;
export const SITE_SECTION_ANIMATIONS = ['none', 'fade', 'slide-up'] as const;
export const SITE_SECTION_DECORATIONS = ['none', 'glow', 'grid', 'dots', 'aurora'] as const;
export const SITE_SECTION_COLUMNS_MAX = 4;

export const ZSiteAnchor = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/);

/**
 * A value for the desktop breakpoint with optional tablet and mobile overrides.
 */
export function zSiteResponsive<T extends z.ZodType>(schema: T) {
  return z.object({
    desktop: schema,
    tablet: schema.optional(),
    mobile: schema.optional()
  });
}

export const ZSiteHidden = z.object({
  desktop: z.boolean().optional(),
  tablet: z.boolean().optional(),
  mobile: z.boolean().optional()
});

export const ZSiteNodeBase = z.object({
  id: ZSiteItemId,
  hidden: ZSiteHidden.optional(),
  anchor: ZSiteAnchor.optional()
});

export const ZSiteSectionStyle = z.object({
  background: z.union([
    z.enum(SITE_SECTION_BACKGROUNDS),
    z.object({ image: ZSiteImage, overlay: z.number().min(0).max(1) })
  ]),
  paddingY: zSiteResponsive(z.enum(SITE_SECTION_SPACING)),
  width: z.enum(SITE_SECTION_WIDTHS),
  animation: z.enum(SITE_SECTION_ANIMATIONS).optional(),
  decoration: z.enum(SITE_SECTION_DECORATIONS).optional()
});
export type TSiteSectionStyle = z.infer<typeof ZSiteSectionStyle>;

export const ZSiteBlockStyle = ZSiteSectionStyle.omit({ decoration: true }).partial();
