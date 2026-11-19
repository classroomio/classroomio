import * as z from 'zod';

import { ZSiteLabel, ZSiteParagraph } from './shared';

/**
 * Text a conversion writes as the author's own: what the legacy landing page took from dashboard translations, and the
 * copy of the platform pages. The dashboard sends it in the admin's language; any field left out falls back to English.
 */
export const ZSiteConversionCopy = z.object({
  catalogHeading: ZSiteLabel.min(1).optional(),
  browseCourses: ZSiteLabel.min(1).optional(),
  catalogTitle: ZSiteLabel.min(1).optional(),
  catalogPageTitle: ZSiteLabel.min(1).optional(),
  courseTemplatePageTitle: ZSiteLabel.min(1).optional(),
  notFoundPageTitle: ZSiteLabel.min(1).optional(),
  notFoundTitle: ZSiteLabel.min(1).optional(),
  notFoundText: ZSiteParagraph.min(1).optional(),
  notFoundButton: ZSiteLabel.min(1).optional()
});
export type TSiteConversionCopy = z.infer<typeof ZSiteConversionCopy>;

export const ZEnableSiteBuilder = z.object({
  copy: ZSiteConversionCopy.default({})
});
export type TEnableSiteBuilder = z.infer<typeof ZEnableSiteBuilder>;
