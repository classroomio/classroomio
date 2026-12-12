import {
  listSitePagesWithDocuments,
  listSitePickedCourseStates,
  listPublishedSitePostSlugs,
  listSitePickedPostStates,
  listSitePublicCoursesBySlugs
} from '@cio/db/queries/site';
import { isFreeLandingPageTheme } from '@cio/utils/constants/org';
import {
  SITE_BLOCK_DEFINITIONS,
  getSitePostsHomePath,
  isSiteFormFieldComplete,
  SITE_LINK_KINDS,
  type TSiteBlock,
  type TSiteChrome,
  type TSiteFormField,
  type TSitePublishCheck,
  type TSitePublishChecks
} from '@cio/utils/validation/site';

import { isSitePaidOrg, requireSite } from './context';

type TCollectedLink = { kind: string; value: string };

const LINK_KINDS = new Set<string>(SITE_LINK_KINDS);

function collectLinks(value: unknown, links: TCollectedLink[] = []): TCollectedLink[] {
  if (Array.isArray(value)) {
    value.forEach((item) => collectLinks(item, links));

    return links;
  }

  if (value === null || typeof value !== 'object') return links;

  const record = value as Record<string, unknown>;

  if (typeof record.kind === 'string' && LINK_KINDS.has(record.kind) && typeof record.value === 'string') {
    links.push({ kind: record.kind, value: record.value });
  }

  Object.values(record).forEach((child) => collectLinks(child, links));

  return links;
}

function collectAnchors(value: unknown, anchors = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    value.forEach((item) => collectAnchors(item, anchors));

    return anchors;
  }

  if (value === null || typeof value !== 'object') return anchors;

  for (const [key, child] of Object.entries(value)) {
    if (key === 'anchor' && typeof child === 'string') anchors.add(child);

    collectAnchors(child, anchors);
  }

  return anchors;
}

function listBlocks(sections: Array<{ columns: Array<{ blocks: TSiteBlock[] }> }>): TSiteBlock[] {
  return sections.flatMap((section) => section.columns.flatMap((column) => column.blocks));
}

/**
 * Runs the pre-publish checks over every page draft and the site chrome. `errors` block a publish, `warnings` do not.
 */
export async function runSitePublishChecks(orgId: string): Promise<TSitePublishChecks> {
  const site = await requireSite(orgId);
  const pages = await listSitePagesWithDocuments(site.id);
  const isPaid = await isSitePaidOrg(orgId);
  const errors: TSitePublishCheck[] = [];
  const warnings: TSitePublishCheck[] = [];

  const pageSlugs = new Set(pages.map((page) => page.slug));
  const chrome = site.draftChrome as TSiteChrome;
  const allLinks = [...pages.flatMap((page) => collectLinks(page.draftDocument)), ...collectLinks(chrome)];
  const courseSlugs = [...new Set(allLinks.filter((link) => link.kind === 'course').map((link) => link.value))];
  const publishedPostSlugs = new Set(await listPublishedSitePostSlugs(site.id));
  const existingCourseSlugs = new Set(
    (await listSitePublicCoursesBySlugs(orgId, courseSlugs)).map((course) => course.slug)
  );

  const checkLinks = (links: TCollectedLink[], pageId: string | null, anchors: Set<string> | null) => {
    for (const link of links) {
      if (link.kind === 'page' && !pageSlugs.has(link.value)) {
        errors.push({ code: 'BROKEN_PAGE_LINK', pageId, blockId: null, detail: link.value });
      }

      if (link.kind === 'course' && !existingCourseSlugs.has(link.value)) {
        errors.push({ code: 'BROKEN_COURSE_LINK', pageId, blockId: null, detail: link.value });
      }

      if (link.kind === 'post' && !publishedPostSlugs.has(link.value)) {
        errors.push({ code: 'BROKEN_POST_LINK', pageId, blockId: null, detail: link.value });
      }

      if (link.kind === 'anchor' && anchors && !anchors.has(link.value)) {
        warnings.push({ code: 'BROKEN_ANCHOR_LINK', pageId, blockId: null, detail: link.value });
      }
    }
  };

  checkLinks(collectLinks(chrome), null, null);

  const hasCustomPages = pages.some((page) => page.kind === 'CUSTOM');
  const hasLearnerPages = pages.some((page) => page.access === 'learners');

  if (!isPaid && (hasCustomPages || hasLearnerPages)) {
    errors.push({ code: 'PLAN_GATED_PAGES', pageId: null, blockId: null, detail: null });
  }

  const hasPaidTheme = !isFreeLandingPageTheme(site.theme.preset) || Object.keys(site.theme.overrides).length > 0;

  if (!isPaid && hasPaidTheme) {
    errors.push({ code: 'PLAN_GATED_THEME', pageId: null, blockId: null, detail: site.theme.preset });
  }

  for (const page of pages) {
    const blocks = listBlocks(page.draftDocument.sections);

    checkLinks(collectLinks(page.draftDocument), page.id, collectAnchors(page.draftDocument));

    if (page.access === 'public' && page.kind !== 'NOT_FOUND' && !page.seo.description) {
      warnings.push({ code: 'EMPTY_SEO_DESCRIPTION', pageId: page.id, blockId: null, detail: null });
    }

    for (const block of blocks) {
      const props = block.props as Record<string, any>;

      if (!isPaid && SITE_BLOCK_DEFINITIONS[block.type].plan === 'paid') {
        errors.push({ code: 'PLAN_GATED_BLOCK', pageId: page.id, blockId: block.id, detail: block.type });
      }

      if (block.type === 'image' && props.image && !props.image.alt) {
        warnings.push({ code: 'MISSING_ALT_TEXT', pageId: page.id, blockId: block.id, detail: null });
      }

      if (block.type === 'form' && props.fields.length === 0) {
        errors.push({ code: 'FORM_WITHOUT_FIELDS', pageId: page.id, blockId: block.id, detail: null });
      }

      if (block.type === 'form' && props.fields.some((field: TSiteFormField) => !isSiteFormFieldComplete(field))) {
        errors.push({ code: 'FORM_FIELD_INCOMPLETE', pageId: page.id, blockId: block.id, detail: null });
      }

      if (block.type === 'form' && props.notifyEmails.length === 0) {
        warnings.push({ code: 'FORM_WITHOUT_RECIPIENT', pageId: page.id, blockId: block.id, detail: null });
      }
    }
  }

  const postsHomePath = getSitePostsHomePath(chrome);

  if (publishedPostSlugs.size > 0 && !pageSlugs.has(postsHomePath)) {
    warnings.push({ code: 'POSTS_HOME_MISSING', pageId: null, blockId: null, detail: postsHomePath });
  }

  for (const picked of await listSitePickedPostStates(site.id)) {
    if (picked.isPublic) continue;

    warnings.push({
      code: 'PICKED_POST_UNAVAILABLE',
      pageId: picked.pageId,
      blockId: picked.blockId,
      detail: picked.title
    });
  }

  const pickedStates = await listSitePickedCourseStates(site.id, orgId);

  for (const picked of pickedStates) {
    if (picked.isPublic) continue;

    warnings.push({
      code: 'PICKED_COURSE_UNAVAILABLE',
      pageId: picked.pageId,
      blockId: picked.blockId,
      detail: picked.title
    });
  }

  return { errors, warnings };
}
