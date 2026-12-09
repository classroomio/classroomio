import { db } from '@cio/db/drizzle';
import {
  createSitePage,
  deleteSitePage,
  listSitePages,
  updateSiteChrome,
  updateSitePageDraft,
  updateSiteTheme
} from '@cio/db/queries/site';
import {
  SITE_DOCUMENT_VERSION,
  ZSitePageDocument,
  ZSiteTheme,
  type TApplySiteTemplate,
  type TSiteChrome,
  type TSitePageDocument
} from '@cio/utils/validation/site';
import {
  buildSiteStarterKit,
  getSiteStarterKitCopyKeys,
  pruneHeaderPageLinks,
  syncHeaderPageLink
} from '@cio/utils/site-builder';
import { SITE_PAID_PAGE_LIMIT } from '@cio/utils/plans';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { assertSitePaid, isSitePaidOrg, requireSite } from './context';
import { assertSafeHrefs, sanitizeSiteDocument } from './sanitize';
import { updateSiteThemeService } from './site';

const SYSTEM_PAGE_COUNT = 4;

function sanitizeKitDocument(document: TSitePageDocument): TSitePageDocument {
  const parsed = ZSitePageDocument.safeParse(sanitizeSiteDocument(document));

  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? 'Invalid template',
      ErrorCodes.SITE_DOCUMENT_INVALID,
      422,
      'copy'
    );
  }

  assertSafeHrefs(parsed.data.sections);

  return parsed.data;
}

function resolveTemplate(input: Extract<TApplySiteTemplate, { mode: 'replace' }>) {
  if (input.kit === 'blank') {
    return {
      theme: ZSiteTheme.parse({ preset: 'minimal' }),
      home: { version: SITE_DOCUMENT_VERSION, sections: [] } satisfies TSitePageDocument,
      pages: []
    };
  }

  const missingKey = getSiteStarterKitCopyKeys(input.kit).find((key) => !input.copy[key]?.trim());

  if (missingKey) {
    throw new AppError(`Missing template text: ${missingKey}`, ErrorCodes.VALIDATION_ERROR, 422, 'copy');
  }

  return buildSiteStarterKit(input.kit, input.copy);
}

/**
 * Applies a theme or a starter kit to the draft; nothing goes live until the next publish.
 * `theme` follows the theme plan rules. `replace` needs a paid plan: it swaps the home page and every custom page for
 * the template's, keeps the system pages, and sets the template's theme. Published revisions are untouched, so History
 * can still restore the old pages.
 */
export async function applySiteTemplateService(orgId: string, actorProfileId: string, input: TApplySiteTemplate) {
  if (input.mode === 'theme') {
    const { theme } = await updateSiteThemeService(orgId, ZSiteTheme.parse({ preset: input.preset }));

    return { theme, replacedPages: false };
  }

  const site = await requireSite(orgId);

  assertSitePaid(await isSitePaidOrg(orgId), 'Replacing your pages with a template requires a paid plan');

  const template = resolveTemplate(input);
  const home = sanitizeKitDocument(template.home);
  const pages = template.pages.map((page) => ({ ...page, document: sanitizeKitDocument(page.document) }));

  if (pages.length + SYSTEM_PAGE_COUNT > SITE_PAID_PAGE_LIMIT) {
    throw new AppError(
      `A site can have at most ${SITE_PAID_PAGE_LIMIT} pages`,
      ErrorCodes.SITE_PAGE_LIMIT_REACHED,
      403
    );
  }

  await db.transaction(async (tx) => {
    const existingPages = await listSitePages(site.id, tx);
    const homePage = existingPages.find((page) => page.kind === 'HOME');

    if (!homePage) throw new AppError('Home page not found', ErrorCodes.SITE_PAGE_NOT_FOUND, 404);

    await updateSitePageDraft(
      {
        siteId: site.id,
        pageId: homePage.id,
        document: home,
        expectedVersion: homePage.draftVersion,
        updatedByProfileId: actorProfileId
      },
      tx
    );

    for (const page of existingPages.filter((candidate) => candidate.kind === 'CUSTOM')) {
      await deleteSitePage(site.id, page.id, tx);
    }

    for (const page of pages) {
      await createSitePage(
        {
          siteId: site.id,
          kind: 'CUSTOM',
          slug: page.slug,
          title: page.title,
          showInNav: page.showInNav,
          access: page.access,
          draftDocument: page.document,
          updatedByProfileId: actorProfileId
        },
        tx
      );
    }

    await updateSiteTheme(site.id, template.theme, tx);

    const keptSlugs = new Set([
      ...existingPages.filter((candidate) => candidate.kind !== 'CUSTOM').map((candidate) => candidate.slug),
      ...pages.map((page) => page.slug)
    ]);
    const chrome = pages
      .filter((page) => page.showInNav)
      .reduce(
        (current, page) => syncHeaderPageLink(current, page, true, () => crypto.randomUUID()),
        pruneHeaderPageLinks(site.draftChrome as TSiteChrome, keptSlugs)
      );

    if (chrome !== site.draftChrome) await updateSiteChrome(site.id, chrome, tx);
  });

  return { theme: template.theme, replacedPages: true };
}
