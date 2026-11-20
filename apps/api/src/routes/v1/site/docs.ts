import { itemResponse } from '@api/utils/openapi/responses';
import {
  ZPublicApiSiteBlocksInsertedResponse,
  ZPublicApiSiteDraftSavedResponse,
  ZPublicApiSitePageResponse,
  ZPublicApiSitePagesResponse,
  ZPublicApiSiteThemeResponse
} from '@cio/utils/validation/public-api';
import { ORG_ADMIN_FORBIDDEN, ORG_ADMIN_RULE } from '../team/docs';

export { ORG_ADMIN_RULE };

export const SITE_TAG = 'Site';

/** Pages hold unpublished work, so no cache (private ones included) may store them. */
export const SITE_CACHE_CONTROL = 'private, no-store';

export const siteForbiddenResponse = (scope: 'site:read' | 'site:write', hasPlanGate = false) => ({
  description: `Missing the ${scope} scope, or ${ORG_ADMIN_FORBIDDEN}${hasPlanGate ? ", or the plan doesn't include it (UPGRADE_REQUIRED)" : ''}`
});

export const siteNotFoundResponse = (what: string) => ({
  description: `Site Builder is not set up for the organization, or ${what}`
});

export const siteInvalidResponse = {
  description: 'Invalid request body, or the change fails the page schema (SITE_DOCUMENT_INVALID, with the field)'
};

export const SitePagesResponse = itemResponse(ZPublicApiSitePagesResponse);
export const SitePageResponse = itemResponse(ZPublicApiSitePageResponse);
export const SiteDraftSavedResponse = itemResponse(ZPublicApiSiteDraftSavedResponse);
export const SiteBlocksInsertedResponse = itemResponse(ZPublicApiSiteBlocksInsertedResponse);
export const SiteThemeResponse = itemResponse(ZPublicApiSiteThemeResponse);
