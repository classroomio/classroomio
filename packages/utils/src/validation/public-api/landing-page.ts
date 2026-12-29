import * as z from 'zod';

import { FEATURED_LEARNING_PATH_LIMIT } from '../learning-path/learning-path';
import { ZHeroVideoInput, ZPublicApiHeroVideo } from '../media/hero-video';

export const ZPublicApiSetFeaturedCourses = z.object({
  courseIds: z
    .array(z.string().uuid())
    .max(4)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Course ids must be unique' })
    .describe(
      'Published courses to show first, in this order (at most 4). Replaces the current list; an empty array clears it, so courses show newest first'
    )
});
export type TPublicApiSetFeaturedCourses = z.infer<typeof ZPublicApiSetFeaturedCourses>;

export const ZPublicApiSetFeaturedLearningPaths = z.object({
  learningPathIds: z
    .array(z.string().uuid())
    .max(FEATURED_LEARNING_PATH_LIMIT)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Learning path ids must be unique' })
    .describe(
      'Published, non-private paths to show first, in this order (at most 4). Replaces the list; an empty array clears it'
    )
});
export type TPublicApiSetFeaturedLearningPaths = z.infer<typeof ZPublicApiSetFeaturedLearningPaths>;

export const ZPublicApiSetLandingHeroVideo = z.object({
  video: ZHeroVideoInput.describe(
    'Hero video: { "url": "https://..." } for a video link, { "assetId": "<uuid>" } for a media library video, or null to remove it'
  )
});
export type TPublicApiSetLandingHeroVideo = z.infer<typeof ZPublicApiSetLandingHeroVideo>;

export const LANDING_HELP_SITE_LINK_LABEL_MAX_LENGTH = 60;

/** The landing page's header and footer link to the help site. The link shows only while the help site has a page anyone can read. */
export const ZPublicApiSetLandingHelpSiteLink = z.object({
  enabled: z
    .boolean()
    .describe(
      'Show the link in the header and footer. It appears only while the help site has a published page anyone can read'
    ),
  label: z
    .string()
    .trim()
    .max(LANDING_HELP_SITE_LINK_LABEL_MAX_LENGTH)
    .describe("The link's text. An empty string uses the help site's own name, or Help center")
});
export type TPublicApiSetLandingHelpSiteLink = z.infer<typeof ZPublicApiSetLandingHelpSiteLink>;

export const ZPublicApiLandingHelpSiteLinkResponse = z.object({
  helpSiteLink: ZPublicApiSetLandingHelpSiteLink
});
export type TPublicApiLandingHelpSiteLinkResponse = z.infer<typeof ZPublicApiLandingHelpSiteLinkResponse>;

export const ZPublicApiLandingHeroVideoResponse = z.object({
  video: ZPublicApiHeroVideo
});
export type TPublicApiLandingHeroVideoResponse = z.infer<typeof ZPublicApiLandingHeroVideoResponse>;
