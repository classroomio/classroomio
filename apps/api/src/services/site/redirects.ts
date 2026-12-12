import { getSiteByOrgId, listSitePages, listSiteRedirects, replaceSiteRedirects } from '@cio/db/queries/site';
import type { TSiteRedirect } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { requireSite } from './context';

export async function listSiteRedirectsService(orgId: string) {
  const site = await getSiteByOrgId(orgId);

  if (!site) return { redirects: [] };

  return { redirects: await listSiteRedirects(site.id) };
}

/**
 * Replaces all redirects. A redirect may not start at a path a page already serves or point at itself.
 */
export async function replaceSiteRedirectsService(orgId: string, redirects: TSiteRedirect[]) {
  const site = await requireSite(orgId);
  const pages = await listSitePages(site.id);
  const pagePaths = new Set(pages.map((page) => `/${page.slug}`));

  redirects.forEach((redirect, index) => {
    if (redirect.fromPath === redirect.toPath) {
      throw new AppError(
        'A redirect cannot point at itself',
        ErrorCodes.VALIDATION_ERROR,
        422,
        `redirects.${index}.toPath`
      );
    }

    if (pagePaths.has(redirect.fromPath)) {
      throw new AppError(
        'A page already uses this path',
        ErrorCodes.SITE_SLUG_TAKEN,
        409,
        `redirects.${index}.fromPath`
      );
    }
  });

  return { redirects: await replaceSiteRedirects(site.id, redirects) };
}
