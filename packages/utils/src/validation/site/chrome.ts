import * as z from 'zod';

import { SITE_POSTS_DEFAULT_HOME_PATH } from '../../constants/site';
import { ZSiteLink } from './link';
import { ZSitePageSlug } from './page';
import { ZSiteImage, ZSiteItemId, ZSiteLabel, ZSiteMediaUrl, ZSiteParagraph, SITE_BUTTON_VARIANTS } from './shared';

export const SITE_HEADER_ITEMS_MAX = 8;
export const SITE_FOOTER_SOCIAL_PLATFORMS = [
  'instagram',
  'x',
  'linkedin',
  'facebook',
  'youtube',
  'github',
  'tiktok',
  'website'
] as const;

const ZSiteHttpsUrl = z
  .string()
  .max(2048)
  .refine((value) => /^https:\/\//i.test(value.trim()), { message: 'URL must start with https://' });

const ZSiteLabeledLink = z.object({ label: ZSiteLabel.min(1), link: ZSiteLink });

const ZSiteNavEntry = z.object({
  id: ZSiteItemId,
  label: ZSiteLabel.min(1),
  description: ZSiteParagraph.optional(),
  link: ZSiteLink
});

const ZSiteNavMegaColumn = z.object({
  id: ZSiteItemId,
  heading: ZSiteLabel.min(1),
  link: ZSiteLink.optional(),
  items: z.array(ZSiteNavEntry).max(8).default([]),
  more: ZSiteLabeledLink.optional()
});

export const ZSiteNavItem = z.discriminatedUnion('kind', [
  z.object({ id: ZSiteItemId, kind: z.literal('link'), label: ZSiteLabel.min(1), link: ZSiteLink }),
  z.object({
    id: ZSiteItemId,
    kind: z.literal('dropdown'),
    label: ZSiteLabel.min(1),
    link: ZSiteLink.optional(),
    children: z.array(ZSiteNavEntry).min(1).max(12)
  }),
  z.object({
    id: ZSiteItemId,
    kind: z.literal('mega'),
    label: ZSiteLabel.min(1),
    columns: z.array(ZSiteNavMegaColumn).min(1).max(4),
    promo: z
      .object({
        title: ZSiteLabel.min(1),
        text: ZSiteParagraph.optional(),
        button: ZSiteLabeledLink.optional()
      })
      .optional()
  })
]);
export type TSiteNavItem = z.infer<typeof ZSiteNavItem>;

export const ZSiteHeader = z.object({
  logo: z.object({ text: ZSiteLabel.optional(), image: ZSiteImage.optional() }).prefault({}),
  items: z.array(ZSiteNavItem).max(SITE_HEADER_ITEMS_MAX).default([]),
  secondaryLink: ZSiteLabeledLink.optional(),
  cta: ZSiteLabeledLink.extend({ variant: z.enum(SITE_BUTTON_VARIANTS).default('primary') }).optional(),
  sticky: z.boolean().default(true),
  transparentOverHero: z.boolean().default(false)
});
export type TSiteHeader = z.infer<typeof ZSiteHeader>;

export const ZSiteAnnouncement = z.object({
  enabled: z.boolean().default(false),
  badge: ZSiteLabel.optional(),
  text: ZSiteLabel.optional(),
  linkLabel: ZSiteLabel.optional(),
  link: ZSiteLink.optional(),
  tone: z.enum(['dark', 'accent', 'light']).default('dark'),
  dismissible: z.boolean().default(true)
});
export type TSiteAnnouncement = z.infer<typeof ZSiteAnnouncement>;

const ZSiteFooterLink = z.object({ id: ZSiteItemId, label: ZSiteLabel.min(1), link: ZSiteLink });

export const ZSiteFooter = z.object({
  brand: z
    .object({
      tagline: ZSiteParagraph.optional(),
      copyright: ZSiteLabel.optional(),
      socials: z
        .array(z.object({ platform: z.enum(SITE_FOOTER_SOCIAL_PLATFORMS), href: ZSiteHttpsUrl }))
        .max(8)
        .default([])
    })
    .prefault({}),
  columns: z
    .array(
      z.object({
        id: ZSiteItemId,
        heading: ZSiteLabel,
        links: z.array(ZSiteFooterLink).max(12).default([]),
        cta: ZSiteLabeledLink.optional()
      })
    )
    .max(5)
    .default([]),
  bottom: z
    .object({
      text: ZSiteLabel.optional(),
      links: z.array(ZSiteFooterLink).max(8).default([])
    })
    .optional()
});
export type TSiteFooter = z.infer<typeof ZSiteFooter>;

export const ZSiteCookieBanner = z.object({
  enabled: z.boolean().default(false),
  title: ZSiteLabel.optional(),
  text: ZSiteParagraph.optional(),
  privacyLink: ZSiteLink.optional()
});

export const ZSiteFloatingContact = z
  .object({
    enabled: z.boolean().default(false),
    channel: z.enum(['whatsapp', 'phone', 'link']).default('whatsapp'),
    link: ZSiteLink.optional(),
    label: ZSiteLabel.optional()
  })
  .refine((contact) => !contact.enabled || contact.link, {
    path: ['link'],
    message: 'A floating contact button needs a link'
  });

export const ZSiteProfile = z.object({
  name: ZSiteLabel.optional(),
  description: ZSiteParagraph.optional(),
  email: z.email().max(254).optional(),
  phone: z
    .string()
    .regex(/^\+?[0-9 ()\-.]{3,32}$/)
    .optional(),
  address: z
    .object({
      street: ZSiteLabel.optional(),
      locality: ZSiteLabel.optional(),
      region: ZSiteLabel.optional(),
      postalCode: z.string().max(20).optional(),
      country: ZSiteLabel.optional()
    })
    .optional(),
  sameAs: z.array(ZSiteHttpsUrl).max(10).default([]),
  logo: ZSiteMediaUrl.optional()
});
export type TSiteProfile = z.infer<typeof ZSiteProfile>;

export const ZSitePostsSettings = z.object({
  homePath: ZSitePageSlug.default(SITE_POSTS_DEFAULT_HOME_PATH)
});
export type TSitePostsSettings = z.infer<typeof ZSitePostsSettings>;

export const ZSiteChrome = z.object({
  header: ZSiteHeader.prefault({}),
  announcement: ZSiteAnnouncement.prefault({}),
  footer: ZSiteFooter.prefault({}),
  cookieBanner: ZSiteCookieBanner.prefault({}),
  floatingContact: ZSiteFloatingContact.prefault({}),
  profile: ZSiteProfile.prefault({}),
  posts: ZSitePostsSettings.optional()
});
export type TSiteChrome = z.infer<typeof ZSiteChrome>;
