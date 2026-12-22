import { AppError, ErrorCodes } from '@api/utils/errors';
import { getKbPageBlocks, KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import type { KbReaderScope } from '@cio/db/queries/kb';
import { getPublicKbPageByOrgSiteAndSlug } from '@cio/db/queries/kb/kb-page';
import { upsertKbPageFeedback } from '@cio/db/queries/kb/kb-page-feedback';
import {
  getPublicKbPagePageByOrgSiteAndSlug,
  listPublicKbPageRowsForOrganization
} from '@cio/db/queries/kb/public-kb-page';
import { toPublicBlockData } from '@cio/utils/validation/block';
import { resolveKbSiteReader, type KbReaderOrgRoles } from './site';
import { resolvePublicKbPageLinks } from './public-kb-page-links';

async function loadReadableSlugsById(organizationId: string, scope: KbReaderScope): Promise<Map<string, string>> {
  const rows = await listPublicKbPageRowsForOrganization(organizationId, scope);

  return new Map(rows.map((row) => [row.id, row.slug]));
}

/** A course whose lessons cite the page. Filled once lessons can cite pages. */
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

/**
 * Loads a help-site page the reader may see, with its public blocks. Types without a public projection are left out.
 */
export async function getPublicKbPageService(siteName: string, kbPageSlug: string, orgRoles: KbReaderOrgRoles) {
  try {
    const reader = await resolveKbSiteReader(siteName, orgRoles);
    if (!reader) return null;

    const kbPage = await getPublicKbPagePageByOrgSiteAndSlug(siteName, kbPageSlug, reader.scope);
    if (!kbPage) return null;

    const blocks = await getKbPageBlocks(kbPage.id);
    const hasPageLinks = blocks.some((block) => block.contents[KB_PAGE_BLOCK_LOCALE]?.includes('data-kb-page-link'));
    const publicSlugsById = hasPageLinks
      ? await loadReadableSlugsById(reader.organizationId, reader.scope)
      : new Map<string, string>();
    const publicBlocks = blocks.flatMap((block) => {
      const data = toPublicKbBlockData(block.type, block.data);
      if (!data) return [];

      const storedContent = block.contents[KB_PAGE_BLOCK_LOCALE] ?? null;
      const content = storedContent ? resolvePublicKbPageLinks(storedContent, publicSlugsById) : null;

      return [{ id: block.id, type: block.type, data, content }];
    });

    const relatedCourses: PublicKbRelatedCourse[] = [];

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
