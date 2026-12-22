import { AppError, ErrorCodes } from '@api/utils/errors';
import { getKbPageBlocks, KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import type { KbReaderScope } from '@cio/db/queries/kb';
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
      const data = toPublicBlockData(block.type, block.data);
      if (!data) return [];

      const storedContent = block.contents[KB_PAGE_BLOCK_LOCALE] ?? null;
      const content = storedContent ? resolvePublicKbPageLinks(storedContent, publicSlugsById) : null;

      return [{ id: block.id, type: block.type, data, content }];
    });

    return { ...kbPage, blocks: publicBlocks };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError('Failed to load public page', ErrorCodes.INTERNAL_ERROR, 500);
  }
}
