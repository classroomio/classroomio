import type {
  TPublicApiCreateKbPage,
  TPublicApiKbPageParam,
  TPublicApiKbPagesQuery,
  TPublicApiUpdateKbPage,
  TPublicApiUpdateKbPageOwner,
  TPublicApiVerifyKbPage
} from '@cio/utils/validation/public-api';
import { blockHasLocalizedContent } from '@cio/utils/validation/block';
import { KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import { getKbPageByIdIncludingDeleted, listKbPagesForActor, type KbPageListRow } from '@cio/db/queries/kb';
import { isOrgTeamRole, resolveKbPageAccess } from '@api/services/kb/access';
import {
  createKbPageBlockService,
  listKbPageBlocksService,
  removeKbPagePlacementService,
  updateKbPageBlockLocaleService
} from '@api/services/kb/blocks';
import {
  createKbPageService,
  deleteKbPageService,
  getKbPageService,
  getReadableKbPage,
  publishKbPageService,
  removeKbPageVerificationService,
  restoreKbPageService,
  unpublishKbPageService,
  updateKbPageOwnerService,
  updateKbPageService,
  updateKbPageVisibilityService,
  verifyKbPageService
} from '@api/services/kb/kb';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { toPublicApiPagination } from '../shared';
import { kbApiReaderScope, resolveKbApiActor, type KbApiActor } from './actor';
import { toPublicKbBlock, toPublicKbPage } from './responses';

function kbPageNotFound() {
  return new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
}

/** Knowledge Base pages only: lesson notes and templates are not part of this API. */
function assertKnowledgeBasePage(kbPage: Pick<KbPageListRow, 'origin' | 'isTemplate'>) {
  if (kbPage.origin !== 'organization' || kbPage.isTemplate) {
    throw kbPageNotFound();
  }
}

async function requireReadableKnowledgeBasePage(actor: KbApiActor, kbPageId: string) {
  const readable = await getReadableKbPage(actor.organizationId, actor.userId, actor.roleId, kbPageId);
  assertKnowledgeBasePage(readable.kbPage);

  return readable;
}

function toActorKbPageBlockScope(actor: KbApiActor, kbPageId: string) {
  return { organizationId: actor.organizationId, userId: actor.userId, roleId: actor.roleId, kbPageId };
}

export async function listPublicApiKbPagesService(
  orgId: string,
  actorId: string | null,
  query: TPublicApiKbPagesQuery
) {
  const actor = await resolveKbApiActor(orgId, actorId);
  if (query.needsReview && !isOrgTeamRole(actor.roleId)) {
    throw new AppError('Only admins and tutors can list pages that need review', ErrorCodes.FORBIDDEN, 403);
  }

  const now = new Date();
  const { rows, total } = await listKbPagesForActor({
    organizationId: orgId,
    userId: actor.userId,
    scope: kbApiReaderScope(actor),
    spaceId: query.spaceId,
    status: query.status,
    verificationExpiredBefore: query.needsReview ? now.toISOString() : undefined,
    inTrash: query.inTrash,
    limit: query.limit,
    offset: (query.page - 1) * query.limit
  });
  const items = rows.map((kbPage) => {
    const { canWrite } = resolveKbPageAccess({
      kbPage,
      organizationId: orgId,
      userId: actor.userId,
      roleId: actor.roleId
    });

    return toPublicKbPage(kbPage, canWrite, now);
  });

  return { items, pagination: toPublicApiPagination(query.page, query.limit, total) };
}

async function getPublicApiKbPageForActor(actor: KbApiActor, kbPageId: string) {
  const kbPage = await getKbPageService(actor.organizationId, actor.userId, actor.roleId, kbPageId);
  assertKnowledgeBasePage(kbPage);

  const blocks = await listKbPageBlocksService(toActorKbPageBlockScope(actor, kbPageId));
  const children = kbPage.children
    .filter((child) => child.origin === 'organization' && !child.isTemplate)
    .map((child) => ({ id: child.id, title: child.title, icon: child.icon, status: child.status }));

  return {
    ...toPublicKbPage(kbPage, kbPage.canWrite, new Date()),
    plainText: kbPage.plainText,
    blocks: blocks.map(toPublicKbBlock),
    children
  };
}

export async function getPublicApiKbPageService(orgId: string, actorId: string | null, params: TPublicApiKbPageParam) {
  const actor = await resolveKbApiActor(orgId, actorId);

  return getPublicApiKbPageForActor(actor, params.pageId);
}

/**
 * Makes `html` the whole body of a text-only page: the first text block takes it and the other text blocks go.
 * A page that holds media or interactive blocks is refused, so nothing but text is ever removed.
 */
async function replaceKbPageTextContent(actor: KbApiActor, kbPageId: string, html: string) {
  const scope = toActorKbPageBlockScope(actor, kbPageId);
  const blocks = await listKbPageBlocksService(scope);
  if (blocks.some((block) => !blockHasLocalizedContent(block.type))) {
    throw new AppError(
      'This page holds blocks other than text; edit it in the dashboard',
      ErrorCodes.KB_PAGE_HAS_RICH_BLOCKS,
      409,
      'content'
    );
  }

  const [first, ...rest] = blocks;
  if (!first) {
    if (html) {
      await createKbPageBlockService(scope, { type: 'note', data: {}, content: html });
    }

    return;
  }

  await updateKbPageBlockLocaleService(scope, first.id, KB_PAGE_BLOCK_LOCALE, {
    content: html,
    expectedVersion: first.version
  });

  for (const block of rest) {
    await removeKbPagePlacementService(scope, block.placementId);
  }
}

export async function createPublicApiKbPageService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiCreateKbPage
) {
  const actor = await resolveKbApiActor(orgId, actorId);
  const created = await createKbPageService(actor.userId, actor.roleId, {
    organizationId: orgId,
    title: payload.title,
    content: '',
    origin: 'organization',
    spaceId: payload.spaceId,
    parentId: payload.parentId
  });

  if (payload.icon !== undefined) {
    await updateKbPageService(orgId, actor.userId, actor.roleId, created.id, { icon: payload.icon });
  }

  if (payload.content) {
    await replaceKbPageTextContent(actor, created.id, payload.content);
  }

  return getPublicApiKbPageForActor(actor, created.id);
}

/**
 * Applies the fields of a page update in order: the move, then title and icon, then the body. Each step checks
 * write access itself, so a failure leaves the earlier steps applied.
 */
export async function updatePublicApiKbPageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam,
  payload: TPublicApiUpdateKbPage
) {
  const actor = await resolveKbApiActor(orgId, actorId);
  const { kbPage } = await requireReadableKnowledgeBasePage(actor, params.pageId);

  if (payload.spaceId !== undefined) {
    const placement = payload.spaceId
      ? { visibility: 'team' as const, spaceId: payload.spaceId }
      : { visibility: 'private' as const };

    await updateKbPageVisibilityService(orgId, actor.userId, actor.roleId, params.pageId, placement);
  }

  const pageFields = {
    title: payload.title,
    icon: payload.icon,
    parentId: payload.parentId
  };
  const changesPageFields = Object.values(pageFields).some((value) => value !== undefined);

  if (changesPageFields) {
    await updateKbPageService(orgId, actor.userId, actor.roleId, params.pageId, pageFields);
  }

  if (payload.content !== undefined) {
    await replaceKbPageTextContent(actor, kbPage.id, payload.content);
  }

  return getPublicApiKbPageForActor(actor, params.pageId);
}

type KbPageAction = (orgId: string, userId: string, roleId: number, kbPageId: string) => Promise<unknown>;

async function runKbPageAction(orgId: string, actorId: string | null, kbPageId: string, action: KbPageAction) {
  const actor = await resolveKbApiActor(orgId, actorId);
  await requireReadableKnowledgeBasePage(actor, kbPageId);
  await action(orgId, actor.userId, actor.roleId, kbPageId);

  return getPublicApiKbPageForActor(actor, kbPageId);
}

export function publishPublicApiKbPageService(orgId: string, actorId: string | null, params: TPublicApiKbPageParam) {
  return runKbPageAction(orgId, actorId, params.pageId, publishKbPageService);
}

export function unpublishPublicApiKbPageService(orgId: string, actorId: string | null, params: TPublicApiKbPageParam) {
  return runKbPageAction(orgId, actorId, params.pageId, unpublishKbPageService);
}

export function verifyPublicApiKbPageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam,
  payload: TPublicApiVerifyKbPage
) {
  return runKbPageAction(orgId, actorId, params.pageId, (organizationId, userId, roleId, kbPageId) =>
    verifyKbPageService(organizationId, userId, roleId, kbPageId, payload)
  );
}

export function removePublicApiKbPageVerificationService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam
) {
  return runKbPageAction(orgId, actorId, params.pageId, removeKbPageVerificationService);
}

export function updatePublicApiKbPageOwnerService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam,
  payload: TPublicApiUpdateKbPageOwner
) {
  return runKbPageAction(orgId, actorId, params.pageId, (organizationId, userId, roleId, kbPageId) =>
    updateKbPageOwnerService(organizationId, userId, roleId, kbPageId, payload)
  );
}

/** Moves a page to the trash; its owner can restore it. */
export async function deletePublicApiKbPageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam
) {
  const actor = await resolveKbApiActor(orgId, actorId);
  await requireReadableKnowledgeBasePage(actor, params.pageId);

  return deleteKbPageService(orgId, actor.userId, actor.roleId, params.pageId);
}

/** Brings a page back from the trash; only its owner can. */
export async function restorePublicApiKbPageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam
) {
  const actor = await resolveKbApiActor(orgId, actorId);
  const kbPage = await getKbPageByIdIncludingDeleted(params.pageId);
  if (!kbPage || kbPage.organizationId !== orgId || kbPage.ownerId !== actor.userId) {
    throw kbPageNotFound();
  }

  assertKnowledgeBasePage(kbPage);
  await restoreKbPageService(orgId, actor.userId, params.pageId);

  return getPublicApiKbPageForActor(actor, params.pageId);
}
