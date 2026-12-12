import { getSiteByOrgId, listSitePages } from '@cio/db/queries/site';
import type { TSitePage } from '@cio/db/types';
import type { TPublicApiCreateSitePage, TPublicApiUpdateSitePage } from '@cio/utils/validation/public-api';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertAssetsBelongToOrg } from '@api/services/site/context';
import { createSitePageService, getSitePageDetail, updateSitePageSettingsService } from '@api/services/site/pages';
import { assertAutomationActor, assertOrgAdmin } from '@api/services/v1/shared';

type TSitePageDetail = Awaited<ReturnType<typeof getSitePageDetail>>;

type TPageSummarySource = Pick<
  TSitePage,
  'id' | 'kind' | 'slug' | 'title' | 'status' | 'showInNav' | 'access' | 'position' | 'draftVersion' | 'updatedAt'
>;

function toPageSummary(page: TPageSummarySource) {
  return {
    id: page.id,
    kind: page.kind,
    slug: page.slug,
    title: page.title,
    status: page.status,
    showInNav: page.showInNav,
    access: page.access,
    position: page.position,
    draftVersion: page.draftVersion,
    updatedAt: page.updatedAt
  };
}

/**
 * The page as the public API returns it: the working copy under `document` and the picked course ids per block.
 */
export function toPublicApiSitePage(detail: TSitePageDetail) {
  return {
    ...toPageSummary(detail),
    seo: detail.seo,
    document: detail.draftDocument,
    blockItems: detail.blockItems
  };
}

/**
 * Throws SITE_NOT_FOUND (404) when the org has not set up Site Builder, which only the dashboard does.
 */
export async function requirePublicApiSite(orgId: string) {
  const site = await getSiteByOrgId(orgId);

  if (site) return site;

  throw new AppError(
    'Site Builder is not set up for this organization. Open Site Builder in the dashboard first.',
    ErrorCodes.SITE_NOT_FOUND,
    404
  );
}

/**
 * Mirrors the dashboard's Site Builder routes (`orgAdminMiddleware`): the key creator must be an org admin.
 */
export async function listPublicApiSitePagesService(orgId: string, actorId: string | null) {
  await assertOrgAdmin(orgId, actorId);

  const site = await requirePublicApiSite(orgId);
  const pages = await listSitePages(site.id);

  return { theme: site.theme, pages: pages.map(toPageSummary) };
}

export async function getPublicApiSitePageService(orgId: string, actorId: string | null, pageId: string) {
  await assertOrgAdmin(orgId, actorId);
  await requirePublicApiSite(orgId);

  return toPublicApiSitePage(await getSitePageDetail(orgId, pageId));
}

/**
 * Creates a blank, public custom page. Slug rules, the page limit and the paid-plan check are the dashboard's.
 */
export async function createPublicApiSitePageService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiCreateSitePage
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  await requirePublicApiSite(orgId);

  const detail = await createSitePageService(orgId, actorId, {
    title: payload.title,
    slug: payload.slug,
    seo: payload.seo ?? {},
    showInNav: payload.showInNav ?? false,
    access: 'public',
    source: { kind: 'blank' }
  });

  return toPublicApiSitePage(detail);
}

/**
 * Changes a page's settings through the dashboard's `updateSitePageSettingsService`, so slug, redirect, header and
 * learners-only plan rules are the same. An SEO image must be an asset of the org. Returns the page as get does.
 */
export async function updatePublicApiSitePageService(
  orgId: string,
  actorId: string | null,
  pageId: string,
  payload: TPublicApiUpdateSitePage
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  await requirePublicApiSite(orgId);
  await assertAssetsBelongToOrg(orgId, payload.seo);

  const detail = await updateSitePageSettingsService(orgId, pageId, actorId, {
    ...payload,
    createRedirect: payload.createRedirect ?? false
  });

  return toPublicApiSitePage(detail);
}
