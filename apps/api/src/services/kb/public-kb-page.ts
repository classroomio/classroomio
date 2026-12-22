import { AppError, ErrorCodes } from '@api/utils/errors';
import { getKbPageBlocks, KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import { getPublicKbPagePageByOrgSiteAndSlug } from '@cio/db/queries/kb/public-kb-page';
import { toPublicBlockData } from '@cio/utils/validation/block';
import { resolveKbSiteReader, type KbReaderOrgRoles } from './site';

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
    const publicBlocks = blocks.flatMap((block) => {
      const data = toPublicBlockData(block.type, block.data);
      if (!data) return [];

      return [{ id: block.id, type: block.type, data, content: block.contents[KB_PAGE_BLOCK_LOCALE] ?? null }];
    });

    return { ...kbPage, blocks: publicBlocks };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError('Failed to load public page', ErrorCodes.INTERNAL_ERROR, 500);
  }
}
