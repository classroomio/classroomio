import { db } from '@cio/db/drizzle';
import { deleteSiteBlockItemsExcept, updateSitePageDraft } from '@cio/db/queries/site';
import {
  SITE_BLOCK_DEFINITIONS,
  ZSitePageDocument,
  type TSiteBlock,
  type TSitePageDocument
} from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { assertAssetsBelongToOrg, assertSitePaid, isSitePaidOrg, requireSite, requireSitePage } from './context';
import { assertSafeHrefs, sanitizeSiteDocument } from './sanitize';

export function listDocumentBlocks(document: TSitePageDocument): TSiteBlock[] {
  return document.sections.flatMap((section) => section.columns.flatMap((column) => column.blocks));
}

function listPaidBlockIds(document: TSitePageDocument): Set<string> {
  return new Set(
    listDocumentBlocks(document)
      .filter((block) => SITE_BLOCK_DEFINITIONS[block.type].plan === 'paid')
      .map((block) => block.id)
  );
}

/**
 * Validates, sanitises and stores a page draft. `expectedVersion` must equal the stored `draftVersion`,
 * otherwise nothing is written and SITE_DRAFT_CONFLICT (409) is thrown.
 * New paid blocks need a paid plan; blocks already in the draft stay editable after a downgrade.
 */
export async function saveSitePageDraft(
  orgId: string,
  pageId: string,
  actorProfileId: string,
  input: { document: TSitePageDocument; expectedVersion: number }
) {
  const site = await requireSite(orgId);
  const page = await requireSitePage(site.id, pageId);
  const parsed = ZSitePageDocument.safeParse(sanitizeSiteDocument(input.document));

  if (!parsed.success) {
    const issue = parsed.error.issues[0];

    throw new AppError(
      issue?.message ?? 'Invalid page document',
      ErrorCodes.SITE_DOCUMENT_INVALID,
      422,
      issue?.path.map(String).join('.')
    );
  }

  const document = parsed.data;
  const blocks = listDocumentBlocks(document);
  const previousPaidBlockIds = listPaidBlockIds(page.draftDocument);
  const addedPaidBlock = [...listPaidBlockIds(document)].some((blockId) => !previousPaidBlockIds.has(blockId));

  if (addedPaidBlock) assertSitePaid(await isSitePaidOrg(orgId), 'One of these blocks requires a paid plan');

  assertSafeHrefs(document.sections);
  await assertAssetsBelongToOrg(orgId, document.sections);

  const saved = await db.transaction(async (tx) => {
    const updated = await updateSitePageDraft(
      {
        siteId: site.id,
        pageId,
        document,
        expectedVersion: input.expectedVersion,
        updatedByProfileId: actorProfileId
      },
      tx
    );

    if (!updated) return null;

    await deleteSiteBlockItemsExcept(
      pageId,
      blocks.map((block) => block.id),
      tx
    );

    return updated;
  });

  if (!saved) {
    throw new AppError(
      'This page was changed by someone else. Reload to see their changes.',
      ErrorCodes.SITE_DRAFT_CONFLICT,
      409
    );
  }

  return { draftVersion: saved.draftVersion, updatedAt: saved.updatedAt };
}
