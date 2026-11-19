import { nanoid } from 'nanoid';

import { replaceSiteBlockItems } from '@cio/db/queries/site';
import { buildSiteBlockNode, insertSiteBlocks, patchSiteBlock, removeSiteBlock } from '@cio/utils/site-builder';
import type { TPublicApiInsertSiteBlocks, TPublicApiUpdateSiteBlock } from '@cio/utils/validation/public-api';
import { ZSiteBlock, type TSiteBlock, type TSitePageDocument } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { PICKABLE_BLOCK_TYPES, assertOrgOwnsCourses } from '@api/services/site/block-items';
import { requireSite, requireSitePage } from '@api/services/site/context';
import { saveSitePageDraft } from '@api/services/site/draft';
import { assertAutomationActor, assertOrgAdmin } from '@api/services/v1/shared';

import { requirePublicApiSite } from './pages';

const MAX_SAVE_ATTEMPTS = 3;

function parseBlockNode(node: unknown, pathPrefix = ''): TSiteBlock {
  const parsed = ZSiteBlock.safeParse(node);

  if (parsed.success) return parsed.data;

  const issue = parsed.error.issues[0];
  const issuePath = [...(pathPrefix ? [pathPrefix] : []), ...(issue?.path.map(String) ?? [])].join('.');

  throw new AppError(
    `${issuePath || 'block'}: ${issue?.message ?? 'Invalid block'}`,
    ErrorCodes.SITE_DOCUMENT_INVALID,
    422,
    issuePath || undefined
  );
}

function assertPickable(type: string, courseIds: string[] | undefined, field: string) {
  if (courseIds === undefined || PICKABLE_BLOCK_TYPES.has(type)) return;

  throw new AppError(`courseIds only applies to course-grid blocks`, ErrorCodes.SITE_DOCUMENT_INVALID, 422, field);
}

/**
 * Applies `edit` to the current working copy and saves it through the dashboard's `saveSitePageDraft`, which
 * validates, sanitises and checks plan limits and asset ownership. The expected version is the one just read, and a
 * save that loses a race against another editor is retried on the newer copy.
 */
async function editDraft(
  orgId: string,
  actorId: string,
  pageId: string,
  edit: (document: TSitePageDocument) => TSitePageDocument
) {
  const site = await requireSite(orgId);

  for (let attempt = 1; ; attempt += 1) {
    const page = await requireSitePage(site.id, pageId);
    const document = edit(page.draftDocument);

    try {
      const saved = await saveSitePageDraft(orgId, pageId, actorId, {
        document,
        expectedVersion: page.draftVersion
      });

      return { pageId, ...saved };
    } catch (error) {
      const isConflict = error instanceof AppError && error.code === ErrorCodes.SITE_DRAFT_CONFLICT;

      if (!isConflict || attempt >= MAX_SAVE_ATTEMPTS) throw error;
    }
  }
}

async function authorizeDraftEdit(orgId: string, actorId: string | null): Promise<string> {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  await requirePublicApiSite(orgId);

  return actorId;
}

/**
 * Inserts blocks into the working copy. Returns the new block ids in the order sent. Picked course ids must all belong
 * to the org and are checked before anything is written.
 */
export async function insertPublicApiSiteBlocksService(
  orgId: string,
  actorId: string | null,
  pageId: string,
  payload: TPublicApiInsertSiteBlocks
) {
  const editorId = await authorizeDraftEdit(orgId, actorId);

  payload.blocks.forEach((block, index) => assertPickable(block.type, block.courseIds, `blocks.${index}.courseIds`));

  const pickedCourseIds = [...new Set(payload.blocks.flatMap((block) => block.courseIds ?? []))];

  await assertOrgOwnsCourses(orgId, pickedCourseIds);

  const nodes = payload.blocks.map((block, index) =>
    parseBlockNode(buildSiteBlockNode(block, nanoid), `blocks.${index}`)
  );
  const saved = await editDraft(orgId, editorId, pageId, (document) => {
    const inserted = insertSiteBlocks(document, nodes, payload.position, nanoid);

    if (inserted) return inserted;

    throw new AppError('Column not found on this page', ErrorCodes.SITE_BLOCK_NOT_FOUND, 404, 'position.columnId');
  });

  for (const [index, block] of payload.blocks.entries()) {
    if (block.courseIds) await replaceSiteBlockItems(pageId, nodes[index]!.id, block.courseIds);
  }

  return { ...saved, blockIds: nodes.map((node) => node.id) };
}

/**
 * Merges props into one block of the working copy; see {@link patchSiteBlock} for the merge rule.
 */
export async function updatePublicApiSiteBlockService(
  orgId: string,
  actorId: string | null,
  pageId: string,
  blockId: string,
  payload: TPublicApiUpdateSiteBlock
) {
  const editorId = await authorizeDraftEdit(orgId, actorId);

  if (payload.courseIds) await assertOrgOwnsCourses(orgId, payload.courseIds);

  const saved = await editDraft(orgId, editorId, pageId, (document) => {
    const patched = patchSiteBlock(document, blockId, payload, nanoid);

    if (!patched) throw new AppError('Block not found on this page', ErrorCodes.SITE_BLOCK_NOT_FOUND, 404);

    assertPickable(patched.block.type, payload.courseIds, 'courseIds');
    parseBlockNode(patched.block);

    return patched.document;
  });

  if (payload.courseIds) await replaceSiteBlockItems(pageId, blockId, payload.courseIds);

  return saved;
}

/**
 * Removes one block from the working copy, and its section when the block was the last one in it.
 */
export async function removePublicApiSiteBlockService(
  orgId: string,
  actorId: string | null,
  pageId: string,
  blockId: string
) {
  const editorId = await authorizeDraftEdit(orgId, actorId);

  return editDraft(orgId, editorId, pageId, (document) => {
    const remaining = removeSiteBlock(document, blockId);

    if (remaining) return remaining;

    throw new AppError('Block not found on this page', ErrorCodes.SITE_BLOCK_NOT_FOUND, 404);
  });
}
