import type { TLocale } from '@cio/db/types';
import {
  createKbPageBlock,
  duplicateKbPageBlock,
  getKbPageBlocks,
  moveKbPagePlacement,
  removeKbPagePlacement,
  replaceKbPageText,
  updateKbPageBlock,
  updateKbPageBlockLocale
} from '@cio/core/services/block/kb-page-block';
import { createHtmlPage } from '@cio/core/services/block/html-page';
import { signHtmlContentUrl } from '@cio/core/utils/html-content';
import type {
  TBlockCreate,
  TBlockDuplicate,
  TBlockLocaleUpdate,
  TBlockUpdate,
  THtmlPageCreate,
  TPlacementMove
} from '@cio/utils/validation/block';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertKbPageNotSynced, assertKbPageWriteAccess } from './access';
import { getReadableKbPage } from './kb';
import { syncKbPagePlainText } from './plain-text';

interface KbPageBlockActor {
  organizationId: string;
  userId: string;
  roleId: number;
  kbPageId: string;
}

/**
 * Loads a page the user may read. Blocks belong to organization pages; a lesson note keeps its single text body.
 */
async function requireBlockPage(actor: KbPageBlockActor) {
  const readable = await getReadableKbPage(actor.organizationId, actor.userId, actor.roleId, actor.kbPageId);
  if (readable.kbPage.origin !== 'organization') {
    throw new AppError('Lesson notes have no blocks', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return readable;
}

async function requireWritableBlockPage(actor: KbPageBlockActor) {
  const { kbPage, sharePermission } = await requireBlockPage(actor);
  assertKbPageWriteAccess({ ...actor, kbPage, sharePermission });
  await assertKbPageNotSynced(actor.kbPageId);
}

export async function listKbPageBlocksService(actor: KbPageBlockActor) {
  await requireBlockPage(actor);

  return getKbPageBlocks(actor.kbPageId);
}

export async function createKbPageBlockService(actor: KbPageBlockActor, input: TBlockCreate) {
  await requireWritableBlockPage(actor);

  const created = await createKbPageBlock(actor.kbPageId, input, { actorProfileId: actor.userId });
  await syncKbPagePlainText(actor.kbPageId);

  return created;
}

export async function updateKbPageBlockService(actor: KbPageBlockActor, blockId: string, input: TBlockUpdate) {
  await requireWritableBlockPage(actor);

  const updated = await updateKbPageBlock(actor.kbPageId, blockId, input, { actorProfileId: actor.userId });
  await syncKbPagePlainText(actor.kbPageId);

  return updated;
}

export async function updateKbPageBlockLocaleService(
  actor: KbPageBlockActor,
  blockId: string,
  locale: TLocale,
  input: TBlockLocaleUpdate
) {
  await requireWritableBlockPage(actor);

  const updated = await updateKbPageBlockLocale(actor.kbPageId, blockId, locale, input, {
    actorProfileId: actor.userId
  });
  await syncKbPagePlainText(actor.kbPageId);

  return updated;
}

export async function moveKbPagePlacementService(actor: KbPageBlockActor, placementId: string, anchor: TPlacementMove) {
  await requireWritableBlockPage(actor);

  const moved = await moveKbPagePlacement(actor.kbPageId, placementId, anchor);
  await syncKbPagePlainText(actor.kbPageId);

  return moved;
}

export async function removeKbPagePlacementService(actor: KbPageBlockActor, placementId: string) {
  await requireWritableBlockPage(actor);

  const removed = await removeKbPagePlacement(actor.kbPageId, placementId, { actorProfileId: actor.userId });
  await syncKbPagePlainText(actor.kbPageId);

  return removed;
}

/**
 * Makes `html` the whole written body of a text-only page in one transaction.
 * @throws AppError 409 KB_PAGE_HAS_RICH_BLOCKS for a page with media or interactive blocks, 409 BLOCK_VERSION_CONFLICT
 *   when a block changed during the call.
 */
export async function replaceKbPageTextService(actor: KbPageBlockActor, html: string) {
  await requireWritableBlockPage(actor);

  await replaceKbPageText(actor.kbPageId, html, { actorProfileId: actor.userId });
  await syncKbPagePlainText(actor.kbPageId);
}

export async function duplicateKbPageBlockService(actor: KbPageBlockActor, blockId: string, input: TBlockDuplicate) {
  await requireWritableBlockPage(actor);

  const duplicated = await duplicateKbPageBlock(actor.kbPageId, blockId, input, { actorProfileId: actor.userId });
  await syncKbPagePlainText(actor.kbPageId);

  return duplicated;
}

/**
 * Stores an uploaded or pasted HTML page for the page's organization.
 * @returns the page reference with a signed URL to show it.
 */
export async function createKbPageHtmlPageService(actor: KbPageBlockActor, input: THtmlPageCreate) {
  await requireWritableBlockPage(actor);

  const page = await createHtmlPage({
    organizationId: actor.organizationId,
    profileId: actor.userId,
    name: input.name,
    html: input.html
  });
  const url = signHtmlContentUrl(page.assetId);

  return { ...page, url };
}
