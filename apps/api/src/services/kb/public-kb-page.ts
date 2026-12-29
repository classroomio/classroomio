import { AppError, ErrorCodes } from '@api/utils/errors';
import { getKbPageBlocks, KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import type { LessonBlock } from '@cio/core/services/block/block-view';
import type { KbReaderScope } from '@cio/db/queries/kb';
import { getPublicKbPageByOrgSiteAndSlug } from '@cio/db/queries/kb/kb-page';
import { upsertKbPageFeedback } from '@cio/db/queries/kb/kb-page-feedback';
import { listAcademyCoursesCitingKbPage } from '@cio/db/queries/kb/citation';
import {
  getPublicKbPagePageByOrgSiteAndSlug,
  listPublicKbPageRowsForOrganization
} from '@cio/db/queries/kb/public-kb-page';
import { toPublicBlockData } from '@cio/utils/validation/block';
import { listKbHeadingAnchors, type TKbHeadingAnchor } from '@cio/utils/functions/kb-heading-anchors';
import { stripKbPageCommentMarks } from '@cio/utils/functions/kb-page-comment-marks';
import { getKbSiteSettingsService, resolveKbSiteReader, type KbReaderOrgRoles } from './site';
import { listKbSectionLinkTargets, resolvePublicKbPageLinks } from './public-kb-page-links';

async function loadReadableSlugsById(organizationId: string, scope: KbReaderScope): Promise<Map<string, string>> {
  const rows = await listPublicKbPageRowsForOrganization(organizationId, scope);

  return new Map(rows.map((row) => [row.id, row.slug]));
}

/** A course on the organization's academy with a lesson written from the page. */
export type PublicKbRelatedCourse = {
  id: string;
  title: string;
  slug: string;
  lessonCount: number;
};

/**
 * Lesson documents have no public projection, but a help page is published on purpose, so its documents
 * show with their signed link and without the storage key.
 */
function toPublicKbBlockData(type: string, data: Record<string, unknown>) {
  if (type !== 'document') return toPublicBlockData(type, data);

  return { type: data.type, name: data.name, size: data.size, link: data.link };
}

function kbBlockContents(blocks: LessonBlock[]): string[] {
  return blocks.flatMap((block) => block.contents[KB_PAGE_BLOCK_LOCALE] ?? []);
}

/** The headings of the readable pages that section links on this page point to, keyed by page id. */
async function loadLinkedKbPageHeadings(
  kbPageId: string,
  blocks: LessonBlock[],
  publicSlugsById: Map<string, string>
): Promise<Map<string, TKbHeadingAnchor[]>> {
  const targetIds = listKbSectionLinkTargets(kbBlockContents(blocks)).filter((targetId) =>
    publicSlugsById.has(targetId)
  );
  const entries = await Promise.all(
    targetIds.map(async (targetId) => {
      const targetBlocks = targetId === kbPageId ? blocks : await getKbPageBlocks(targetId);

      return [targetId, listKbHeadingAnchors(kbBlockContents(targetBlocks))] as const;
    })
  );

  return new Map(entries);
}

function toPublicKbBlocks(
  blocks: LessonBlock[],
  publicSlugsById: Map<string, string>,
  headingsByPageId: Map<string, TKbHeadingAnchor[]>
) {
  return blocks.flatMap((block) => {
    const data = toPublicKbBlockData(block.type, block.data);
    if (!data) return [];

    const storedContent = block.contents[KB_PAGE_BLOCK_LOCALE] ?? null;
    const readerContent = storedContent ? stripKbPageCommentMarks(storedContent, () => false) : null;
    const content = readerContent ? resolvePublicKbPageLinks(readerContent, publicSlugsById, headingsByPageId) : null;

    return [{ id: block.id, type: block.type, data, content }];
  });
}

/**
 * A page's blocks as readers outside the team see them: public data only, no inline comment marks, and links to
 * pages the reader's scope cannot open reduced to their label. Types without a public projection are left out.
 */
export async function loadReaderKbBlocks(organizationId: string, scope: KbReaderScope, kbPageId: string) {
  const blocks = await getKbPageBlocks(kbPageId);
  const hasPageLinks = blocks.some((block) => block.contents[KB_PAGE_BLOCK_LOCALE]?.includes('data-kb-page-link'));
  const publicSlugsById = hasPageLinks ? await loadReadableSlugsById(organizationId, scope) : new Map<string, string>();
  const headingsByPageId = hasPageLinks
    ? await loadLinkedKbPageHeadings(kbPageId, blocks, publicSlugsById)
    : new Map<string, TKbHeadingAnchor[]>();

  return toPublicKbBlocks(blocks, publicSlugsById, headingsByPageId);
}

/**
 * Loads a help-site page the reader may see, with its public blocks. Types without a public projection are left out.
 */
export async function getPublicKbPageService(siteName: string, kbPageSlug: string, orgRoles: KbReaderOrgRoles) {
  try {
    const reader = await resolveKbSiteReader(siteName, orgRoles);
    if (!reader) return null;

    const kbPage = await getPublicKbPagePageByOrgSiteAndSlug(siteName, kbPageSlug, reader.scope);
    if (!kbPage) return null;

    const publicBlocks = await loadReaderKbBlocks(reader.organizationId, reader.scope, kbPage.id);

    const siteSettings = await getKbSiteSettingsService(reader.organizationId);
    const citingCourses = siteSettings.features.relatedCourses
      ? await listAcademyCoursesCitingKbPage(reader.organizationId, kbPage.id)
      : [];
    const relatedCourses: PublicKbRelatedCourse[] = citingCourses.map((course) => ({
      id: course.id,
      title: course.title,
      slug: course.slug,
      lessonCount: course.lessonCount
    }));

    return { ...kbPage, blocks: publicBlocks, relatedCourses };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError('Failed to load public page', ErrorCodes.INTERNAL_ERROR, 500);
  }
}

/**
 * Records a reader's "Did this answer your question?" answer on a help-site page the reader may see.
 * @returns false when the page is not readable on the help site.
 */
export async function recordPublicKbPageFeedbackService(
  siteName: string,
  kbPageSlug: string,
  visitorKey: string,
  helpful: boolean,
  orgRoles: KbReaderOrgRoles
) {
  const reader = await resolveKbSiteReader(siteName, orgRoles);
  if (!reader) return false;

  const kbPage = await getPublicKbPageByOrgSiteAndSlug(siteName, kbPageSlug, reader.scope);
  if (!kbPage) return false;

  await upsertKbPageFeedback(kbPage.id, visitorKey, helpful);

  return true;
}
