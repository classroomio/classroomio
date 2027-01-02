import { randomUUID } from 'node:crypto';

import { AppError, ErrorCodes } from '@api/utils/errors';
import type { TBlockCreate } from '@cio/utils/validation/block';
import {
  countOrganizationKbPagesByOwner,
  createKbPage,
  getLessonCaptureKbPage,
  getMaxChildSortOrder,
  getKbPageById,
  getKbPageByIdIncludingDeleted,
  getKbPageVersionById,
  getKbPageVersionHistory,
  hardDeleteKbPage,
  insertKbPageVersion,
  listAccessibleKbPages,
  listKbPageChildren,
  listKbPagesForSidebar,
  listKbPagesLinkingTo,
  listKbPageTemplates,
  listPublicKbPageSlugsForOrganization,
  listTrashedKbPages,
  restoreKbPage,
  softDeleteKbPage,
  updateKbPage,
  wouldCreateCycle,
  cascadeKbPagePlacement,
  placeKbPageAmongSiblings,
  ensureKbPageSlug,
  ensureKbSpaceSlugs,
  listKbPagesWithExpiredVerification,
  getKbPageSyncedFrom,
  listKbPagesByIds,
  type KbPageListRow,
  type SidebarKbPageRow
} from '@cio/db/queries/kb';
import { selectKbPageViewTotals } from '@cio/db/queries/marketing';
import { getProfilesByIds } from '@cio/db/queries/auth';
import { getKbPageFeedbackSummary } from '@cio/db/queries/kb/kb-page-feedback';
import { addKbPageFavorite, isKbPageFavorited, removeKbPageFavorite } from '@cio/db/queries/kb/favorite';
import {
  getKbPageSharePermission,
  listKbPageShares,
  listSharePermissionsForKbPages,
  replaceKbPageShares,
  type KbPageShareGrant
} from '@cio/db/queries/kb/share';
import { getKbPageTagsForOrganization, replaceKbPageTagAssignments } from '@cio/db/queries/kb/tag';
import {
  getActiveOrganizationPlan,
  getOrganizationById,
  getOrganizationMemberIdByOrgAndProfile,
  listActiveOrganizationRoles
} from '@cio/db/queries/organization';
import { verifyLessonBelongsToCourse } from '@cio/core/services/agent/chat-context';
import {
  copyKbPageBlocks,
  createKbPageBlock,
  fillEmptyKbPageBlocks,
  getKbPageBlocks,
  replaceKbPageText
} from '@cio/core/services/block/kb-page-block';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { BASIC_ORGANIZATION_KB_PAGE_LIMIT, PLAN } from '@cio/utils/plans/constants';
import type {
  TCreateKbPage,
  TCreateKbPageFromBuiltInTemplate,
  TCreateKbPageFromTemplate,
  TDuplicateKbPage,
  TListKbPagesQuery,
  TKbPageOrigin,
  TReplaceKbPageShares,
  TUpdateKbPage,
  TUpdateKbPageOwner,
  TUpdateKbPageVisibility,
  TVerifyKbPage
} from '@cio/utils/validation/kb';
import { KB_PAGE_VERIFICATION_DAYS } from '@cio/utils/validation/kb';
import { resolveSlugCollision } from '@cio/utils/validation/shared/slug';
import {
  getKbBuiltInTemplateById,
  kbPageCoverUrl,
  type KbTemplateBlock,
  type KbTemplatePage
} from '@cio/utils/constants/kb-page-templates';
import type { TKbPage, TPlan } from '@db/types';
import { assertKbPageNotSynced, assertKbPageWriteAccess, isOrgTeamRole, resolveKbPageAccess } from './access';
import { htmlToMarkdown } from '@api/utils/html-to-markdown';
import { htmlToPlainText } from './plain-text';
import { ensureDefaultKbSpace, getOrganizationKbSpace } from './spaces';
import { addKbVerificationDays, kbPageReviewReasons } from './verification';
import { countOutdatedLessonsByKbPage } from './citations';

type KbPagePlacement = Pick<TKbPage, 'visibility' | 'spaceId'>;

const PRIVATE_PLACEMENT: KbPagePlacement = { visibility: 'private', spaceId: null };

/**
 * Starts an organization page's block list with one Note holding `html`. Lesson notes keep their text body instead.
 */
async function addKbPageNoteBlock(kbPageId: string, html: string, actorProfileId: string, dbClient?: DbOrTxClient) {
  if (!html) return;

  await createKbPageBlock(kbPageId, { type: 'note', data: {}, content: html }, { actorProfileId }, dbClient);
}

function kbTemplateBlockInput(block: KbTemplateBlock): TBlockCreate {
  if (block.type === 'note') return { type: 'note', data: {}, content: block.html };

  const items = block.items.map((item) => ({ id: randomUUID(), title: item.title, body: item.body }));

  return { type: 'accordion', data: { items } };
}

/** Writes a template page's blocks in order: its HTML as a Note, then any further blocks. */
async function addKbTemplatePageBlocks(
  kbPageId: string,
  templatePage: KbTemplatePage,
  actorProfileId: string,
  dbClient?: DbOrTxClient
) {
  await addKbPageNoteBlock(kbPageId, templatePage.html, actorProfileId, dbClient);

  for (const block of templatePage.blocks ?? []) {
    const input = kbTemplateBlockInput(block);
    await createKbPageBlock(kbPageId, input, { actorProfileId }, dbClient);
  }
}

async function getOrganizationPlanName(orgId: string): Promise<TPlan> {
  const activePlan = await getActiveOrganizationPlan(orgId);

  return activePlan?.planName ?? 'BASIC';
}

/**
 * Where a new organization page goes: a picked space, private when `spaceId` is null, else the org default. A team
 * default puts the page in the first space; students always get a private page.
 */
async function resolveNewKbPagePlacement(params: {
  organizationId: string;
  userId: string;
  roleId: number;
  spaceId?: string | null;
}): Promise<KbPagePlacement> {
  if (params.spaceId === null) {
    return PRIVATE_PLACEMENT;
  }

  if (params.spaceId) {
    if (!isOrgTeamRole(params.roleId)) {
      throw new AppError('Only admins and tutors can add pages to a space', ErrorCodes.FORBIDDEN, 403);
    }

    const space = await getOrganizationKbSpace(params.organizationId, params.spaceId);

    return { visibility: 'team', spaceId: space.id };
  }

  if (!isOrgTeamRole(params.roleId)) {
    return PRIVATE_PLACEMENT;
  }

  const organization = await getOrganizationById(params.organizationId);
  if (organization?.settings?.kb?.defaultVisibility !== 'team') {
    return PRIVATE_PLACEMENT;
  }

  const space = await ensureDefaultKbSpace(params.organizationId, params.userId);

  return { visibility: 'team', spaceId: space.id };
}

function assertKbPagePublishable(kbPage: KbPageListRow, roleId: number) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Only admins and tutors can publish pages', ErrorCodes.FORBIDDEN, 403);
  }

  if (kbPage.origin !== 'organization' || kbPage.isTemplate || !kbPage.spaceId) {
    throw new AppError('Only pages in a space can be published', ErrorCodes.VALIDATION_ERROR, 400);
  }
}

export async function assertOrganizationKbPageCreationAllowed(organizationId: string, ownerId: string): Promise<void> {
  const planName = await getOrganizationPlanName(organizationId);

  if (planName !== PLAN.BASIC) {
    return;
  }

  const workspaceCount = await countOrganizationKbPagesByOwner(organizationId, ownerId);

  if (workspaceCount >= BASIC_ORGANIZATION_KB_PAGE_LIMIT) {
    throw new AppError(
      `Your plan allows up to ${BASIC_ORGANIZATION_KB_PAGE_LIMIT} organization pages`,
      ErrorCodes.KB_PAGES_LIMIT_REACHED,
      403
    );
  }
}

export async function getReadableKbPage(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const sharePermission = await getKbPageSharePermission(kbPageId, userId);
  const access = resolveKbPageAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  if (!access.canRead) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return { kbPage, canWrite: access.canWrite, sharePermission };
}

async function getWritableParentKbPage(params: {
  organizationId: string;
  userId: string;
  roleId: number;
  parentId: string;
}) {
  const parent = await getKbPageById(params.parentId);

  if (!parent || parent.organizationId !== params.organizationId) {
    throw new AppError('Parent page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  if (parent.origin !== 'organization' || parent.isTemplate) {
    throw new AppError('Invalid parent page', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const sharePermission = await getKbPageSharePermission(params.parentId, params.userId);
  const access = resolveKbPageAccess({
    kbPage: parent,
    organizationId: params.organizationId,
    userId: params.userId,
    roleId: params.roleId,
    sharePermission
  });

  if (!access.canWrite) {
    throw new AppError('Parent page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return parent;
}

function mapSidebarKbPage(
  kbPage: SidebarKbPageRow,
  organizationId: string,
  userId: string,
  roleId: number,
  sharePermissions: Map<string, 'read' | 'write'>
) {
  const sharePermission = sharePermissions.get(kbPage.id) ?? null;
  const access = resolveKbPageAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  return access.canRead ? [{ ...kbPage, canWrite: access.canWrite }] : [];
}

async function validateShareGrantees(organizationId: string, grants: KbPageShareGrant[]) {
  const uniqueProfileIds = Array.from(new Set(grants.map((grant) => grant.profileId)));

  for (const profileId of uniqueProfileIds) {
    const memberId = await getOrganizationMemberIdByOrgAndProfile(organizationId, profileId);

    if (!memberId) {
      throw new AppError('One or more share recipients are invalid', ErrorCodes.VALIDATION_ERROR, 400, 'grants');
    }
  }
}

async function validateLessonCaptureContext(params: { organizationId: string; courseId?: string; lessonId?: string }) {
  if (!params.lessonId || !params.courseId) {
    throw new AppError('Lesson capture pages require courseId and lessonId', ErrorCodes.VALIDATION_ERROR, 400);
  }

  await verifyLessonBelongsToCourse(params.lessonId, params.courseId);
}

export async function listKbPagesService(
  organizationId: string,
  userId: string,
  roleId: number,
  query: TListKbPagesQuery
) {
  const kbPages = await listAccessibleKbPages({
    organizationId,
    userId,
    isTeamMember: isOrgTeamRole(roleId),
    scope: query.scope,
    origin: query.origin,
    courseId: query.courseId,
    lessonId: query.lessonId,
    search: query.search,
    tagId: query.tagId,
    isTemplate: query.isTemplate
  });

  const { attachTagsToKbPages } = await import('./tags');

  return attachTagsToKbPages(organizationId, kbPages);
}

export async function listKbPagesSidebarService(organizationId: string, userId: string, roleId: number) {
  const kbPages = await listKbPagesForSidebar({ organizationId, userId });
  const sharePermissions = await listSharePermissionsForKbPages(
    userId,
    kbPages.map((kbPage) => kbPage.id)
  );

  const readableKbPages = kbPages.flatMap((kbPage) =>
    mapSidebarKbPage(kbPage, organizationId, userId, roleId, sharePermissions)
  );
  const readableIds = new Set(readableKbPages.map((kbPage) => kbPage.id));
  const sidebarKbPages = readableKbPages.map((kbPage) =>
    kbPage.parentId && !readableIds.has(kbPage.parentId) ? { ...kbPage, parentId: null } : kbPage
  );
  const { attachTagsToKbPages } = await import('./tags');

  return attachTagsToKbPages(organizationId, sidebarKbPages);
}

export async function favoriteKbPageService(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  await addKbPageFavorite(userId, kbPageId);

  return { kbPageId, favorited: true };
}

export async function unfavoriteKbPageService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  await removeKbPageFavorite(userId, kbPageId);

  return { kbPageId, favorited: false };
}

export async function listKbPageSharesService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  if (kbPage.visibility !== 'private') {
    throw new AppError('Only private pages support individual shares', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return listKbPageShares(kbPageId);
}

export async function replaceKbPageSharesService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TReplaceKbPageShares
) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  if (kbPage.visibility !== 'private') {
    throw new AppError('Only private pages support individual shares', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const grants = data.grants.filter((grant) => grant.profileId !== kbPage.ownerId);
  await validateShareGrantees(organizationId, grants);

  return replaceKbPageShares(kbPageId, userId, grants);
}

export async function listTrashedKbPagesService(organizationId: string, userId: string) {
  return listTrashedKbPages(userId, organizationId);
}

export async function restoreKbPageService(organizationId: string, userId: string, kbPageId: string) {
  const kbPage = await getKbPageByIdIncludingDeleted(kbPageId);

  if (!kbPage || kbPage.organizationId !== organizationId || kbPage.ownerId !== userId) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  if (!kbPage.deletedAt) {
    return kbPage;
  }

  const restored = await restoreKbPage(kbPageId);

  if (!restored) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return (await getKbPageById(kbPageId))!;
}

export async function permanentDeleteKbPageService(organizationId: string, userId: string, kbPageId: string) {
  const kbPage = await getKbPageByIdIncludingDeleted(kbPageId);

  if (!kbPage || kbPage.organizationId !== organizationId || kbPage.ownerId !== userId) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  await hardDeleteKbPage(kbPageId);

  return { id: kbPageId };
}

/**
 * Pages that link to this one and that the reader may open, for the page's Linked from list.
 */
const MAX_BACKLINKS = 50;

async function listReadableBacklinks(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const candidates = await listKbPagesLinkingTo(organizationId, kbPageId);
  const sharePermissions = await listSharePermissionsForKbPages(
    userId,
    candidates.map((candidate) => candidate.id)
  );

  return candidates
    .filter((candidate) => {
      const sharePermission = sharePermissions.get(candidate.id) ?? null;

      return resolveKbPageAccess({ kbPage: candidate, organizationId, userId, roleId, sharePermission }).canRead;
    })
    .slice(0, MAX_BACKLINKS)
    .map((candidate) => ({ id: candidate.id, title: candidate.title, icon: candidate.icon }));
}

async function getProfileFullname(profileId: string | null) {
  if (!profileId) return null;

  const [editor] = await getProfilesByIds([profileId]);

  return editor?.fullname ?? null;
}

export async function getKbPageService(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const { kbPage, canWrite } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  const childRows = await listKbPageChildren(kbPageId);
  const childSharePermissions = await listSharePermissionsForKbPages(
    userId,
    childRows.map((child) => child.id)
  );
  const children = childRows.filter(
    (child) =>
      resolveKbPageAccess({
        kbPage: child,
        organizationId,
        userId,
        roleId,
        sharePermission: childSharePermissions.get(child.id) ?? null
      }).canRead
  );
  const favorited = await isKbPageFavorited(userId, kbPageId);
  const viewRows = await selectKbPageViewTotals(organizationId, [kbPageId]);
  const publicPageViews = viewRows.find((row) => row.kbPageId === kbPageId)?.views ?? 0;
  const linkedFrom = await listReadableBacklinks(organizationId, userId, roleId, kbPageId);
  const updatedByFullname = await getProfileFullname(kbPage.updatedBy);
  const readerFeedback = await getKbPageFeedbackSummary(kbPageId);
  const syncedFrom = await getKbPageSyncedFrom(kbPageId);

  return {
    ...kbPage,
    canWrite,
    children,
    isFavorited: favorited,
    publicPageViews,
    linkedFrom,
    updatedByFullname,
    readerFeedback,
    syncedFrom
  };
}

export async function createKbPageService(ownerId: string, roleId: number, data: TCreateKbPage) {
  if (data.organizationId && data.origin === 'organization') {
    await assertOrganizationKbPageCreationAllowed(data.organizationId, ownerId);
  }

  if (data.origin === 'lesson_capture') {
    await validateLessonCaptureContext({
      organizationId: data.organizationId,
      courseId: data.courseId,
      lessonId: data.lessonId
    });

    const existing = await getLessonCaptureKbPage({
      organizationId: data.organizationId,
      ownerId,
      lessonId: data.lessonId!
    });

    if (existing) {
      throw new AppError('A lesson page already exists for this lesson', ErrorCodes.KB_PAGE_LESSON_CAPTURE_EXISTS, 409);
    }
  }

  const plainText = htmlToPlainText(data.content ?? '');
  let placement =
    data.origin === 'organization' && !data.parentId
      ? await resolveNewKbPagePlacement({
          organizationId: data.organizationId,
          userId: ownerId,
          roleId,
          spaceId: data.spaceId
        })
      : PRIVATE_PLACEMENT;
  let kbPageOwnerId = ownerId;
  let parentId: string | null = data.parentId ?? null;
  let sortOrder = data.sortOrder ?? 0;

  if (data.parentId) {
    const parent = await getWritableParentKbPage({
      organizationId: data.organizationId,
      userId: ownerId,
      roleId,
      parentId: data.parentId
    });

    placement = { visibility: parent.visibility, spaceId: parent.spaceId };
    kbPageOwnerId = parent.visibility === 'private' ? ownerId : parent.ownerId;
    parentId = parent.id;
    sortOrder = data.sortOrder ?? (await getMaxChildSortOrder(parent.id)) + 1;
  }

  const kbPage = await createKbPage({
    organizationId: data.organizationId,
    ownerId: kbPageOwnerId,
    title: data.title,
    content: data.content ?? '',
    plainText,
    origin: data.origin,
    visibility: placement.visibility,
    spaceId: placement.spaceId,
    status: 'draft',
    isTemplate: false,
    courseId: data.courseId ?? null,
    lessonId: data.lessonId ?? null,
    videoAnchors: data.videoAnchors ?? [],
    parentId,
    sortOrder
  });

  if (kbPage.origin === 'organization') {
    await addKbPageNoteBlock(kbPage.id, data.content ?? '', ownerId);
  } else if (kbPage.content) {
    await insertKbPageVersion({
      kbPageId: kbPage.id,
      oldContent: null,
      newContent: kbPage.content,
      changedBy: ownerId,
      changeSource: 'manual'
    });
  }

  return { ...(await getKbPageById(kbPage.id))!, canWrite: true };
}

export async function listKbPageTemplatesService(organizationId: string, roleId: number) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }

  return listKbPageTemplates(organizationId);
}

export async function convertKbPageToTemplateService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  if (kbPage.origin !== 'organization') {
    throw new AppError('Only workspace pages can become templates', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (kbPage.isTemplate) {
    return { ...kbPage, canWrite: true };
  }

  const templateKbPage = await createKbPage({
    organizationId,
    ownerId: userId,
    title: kbPage.title,
    content: kbPage.content,
    plainText: kbPage.plainText,
    origin: 'organization',
    visibility: 'private',
    isTemplate: true,
    courseId: null,
    lessonId: null,
    videoAnchors: kbPage.videoAnchors ?? []
  });

  if (templateKbPage.content) {
    await insertKbPageVersion({
      kbPageId: templateKbPage.id,
      oldContent: null,
      newContent: templateKbPage.content,
      changedBy: userId,
      changeSource: 'manual'
    });
  }

  const sourceTags = await getKbPageTagsForOrganization(organizationId, kbPageId);

  if (sourceTags.length > 0) {
    await replaceKbPageTagAssignments(
      templateKbPage.id,
      sourceTags.map((tag) => tag.id)
    );
  }

  const refreshed = await getKbPageById(templateKbPage.id);

  if (!refreshed) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return { ...refreshed, canWrite: true };
}

export async function unsetKbPageTemplateService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  if (!kbPage.isTemplate) {
    return { ...kbPage, canWrite: true };
  }

  const updated = await updateKbPage(kbPageId, {
    isTemplate: false,
    updatedAt: new Date().toISOString()
  });

  if (!updated) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const refreshed = await getKbPageById(kbPageId);

  if (!refreshed) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return { ...refreshed, canWrite: true };
}

async function copyKbPageTree(params: {
  sourceKbPageId: string;
  title?: string;
  organizationId: string;
  ownerId: string;
  placement: KbPagePlacement;
  parentId?: string | null;
  sortOrder?: number;
  canCopyChild?: (child: KbPageListRow) => Promise<boolean>;
}): Promise<KbPageListRow> {
  const source = await getKbPageById(params.sourceKbPageId);

  if (!source) {
    throw new AppError('Template not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const kbPage = await createKbPage({
    organizationId: params.organizationId,
    ownerId: params.ownerId,
    title: params.title ?? source.title,
    content: source.content,
    plainText: source.plainText,
    origin: 'organization',
    visibility: params.placement.visibility,
    spaceId: params.placement.spaceId,
    status: 'draft',
    isTemplate: false,
    courseId: null,
    lessonId: null,
    videoAnchors: source.videoAnchors ?? [],
    parentId: params.parentId ?? null,
    sortOrder: params.sortOrder ?? 0,
    coverImageUrl: source.coverImageUrl ?? null,
    icon: source.icon ?? null
  });

  await db.transaction((tx) => copyKbPageBlocks(source.id, kbPage.id, params.ownerId, tx));

  const children = await listKbPageChildren(params.sourceKbPageId);
  let copiedChildCount = 0;

  for (const child of children) {
    if (params.canCopyChild && !(await params.canCopyChild(child))) {
      continue;
    }

    await copyKbPageTree({
      sourceKbPageId: child.id,
      organizationId: params.organizationId,
      ownerId: params.ownerId,
      placement: params.placement,
      parentId: kbPage.id,
      sortOrder: copiedChildCount,
      canCopyChild: params.canCopyChild
    });
    copiedChildCount += 1;
  }

  const refreshed = await getKbPageById(kbPage.id);

  if (!refreshed) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return refreshed;
}

/**
 * The empty page a template fills in place. Applying needs write access and a page without blocks, so a template
 * never overwrites what someone wrote.
 */
async function getTemplateTargetKbPage(params: {
  organizationId: string;
  userId: string;
  roleId: number;
  targetKbPageId: string;
}) {
  const target = await getWritableParentKbPage({
    organizationId: params.organizationId,
    userId: params.userId,
    roleId: params.roleId,
    parentId: params.targetKbPageId
  });
  await assertKbPageNotSynced(target.id);

  const blocks = await getKbPageBlocks(target.id);

  if (blocks.length > 0) {
    throw new AppError('Templates can only fill an empty page', ErrorCodes.VALIDATION_ERROR, 409);
  }

  return target;
}

/**
 * Child pages of a template target sit in its space and, like any sub-page, belong to the parent's owner unless the
 * parent is private.
 */
function templateChildPlacement(target: KbPageListRow, userId: string) {
  return {
    placement: { visibility: target.visibility, spaceId: target.spaceId } as KbPagePlacement,
    ownerId: target.visibility === 'private' ? userId : target.ownerId
  };
}

async function fillKbPageFromTemplate(params: {
  target: KbPageListRow;
  userId: string;
  title: string | null;
  icon: string | null;
  coverImageUrl: string | null;
  addBlocks: (tx: DbOrTxClient) => Promise<void>;
}) {
  const { target } = params;
  const title = params.title ?? target.title;
  const icon = target.icon ?? params.icon;
  const coverImageUrl = target.coverImageUrl ?? params.coverImageUrl;

  await fillEmptyKbPageBlocks(target.id, params.addBlocks);
  await updateKbPage(target.id, {
    title,
    icon,
    coverImageUrl,
    updatedBy: params.userId,
    updatedAt: new Date().toISOString()
  });
}

async function mergeTemplateTags(organizationId: string, templateKbPageId: string, kbPageId: string) {
  const templateTags = await getKbPageTagsForOrganization(organizationId, templateKbPageId);

  if (templateTags.length === 0) return;

  const existingTags = await getKbPageTagsForOrganization(organizationId, kbPageId);
  const tagIds = new Set([...existingTags, ...templateTags].map((tag) => tag.id));

  await replaceKbPageTagAssignments(kbPageId, [...tagIds]);
}

async function refreshedKbPage(kbPageId: string) {
  const refreshed = await getKbPageById(kbPageId);

  if (!refreshed) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return refreshed;
}

/**
 * Copies an organization template. With `targetKbPageId` it fills that empty page in place (title unless
 * `keepTitle`, icon and cover when the page has none, blocks, tags and sub-pages) and keeps its space, parent and
 * status. Otherwise it creates a new page in `spaceId` or the default placement.
 */
export async function createKbPageFromTemplateService(
  ownerId: string,
  organizationId: string,
  roleId: number,
  data: TCreateKbPageFromTemplate
) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }

  const template = await getKbPageById(data.templateKbPageId);

  if (
    !template ||
    template.organizationId !== organizationId ||
    !template.isTemplate ||
    template.origin !== 'organization'
  ) {
    throw new AppError('Template not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  if (data.targetKbPageId) {
    const target = await getTemplateTargetKbPage({
      organizationId,
      userId: ownerId,
      roleId,
      targetKbPageId: data.targetKbPageId
    });
    const templateChildren = await listKbPageChildren(template.id);

    if (templateChildren.length > 0) {
      await assertOrganizationKbPageCreationAllowed(organizationId, ownerId);
    }

    await fillKbPageFromTemplate({
      target,
      userId: ownerId,
      title: data.keepTitle ? null : template.title,
      icon: template.icon ?? null,
      coverImageUrl: template.coverImageUrl ?? null,
      addBlocks: (tx) => copyKbPageBlocks(template.id, target.id, ownerId, tx)
    });

    const child = templateChildPlacement(target, ownerId);
    let sortOrder = (await getMaxChildSortOrder(target.id)) + 1;

    for (const templateChild of templateChildren) {
      await copyKbPageTree({
        sourceKbPageId: templateChild.id,
        organizationId,
        ownerId: child.ownerId,
        placement: child.placement,
        parentId: target.id,
        sortOrder
      });
      sortOrder += 1;
    }

    await mergeTemplateTags(organizationId, template.id, target.id);
    const refreshedTarget = await refreshedKbPage(target.id);

    return { ...refreshedTarget, canWrite: true };
  }

  await assertOrganizationKbPageCreationAllowed(organizationId, ownerId);

  const placement = await resolveNewKbPagePlacement({ organizationId, userId: ownerId, roleId, spaceId: data.spaceId });
  const copied = await copyKbPageTree({
    sourceKbPageId: template.id,
    organizationId,
    ownerId,
    placement
  });

  await mergeTemplateTags(organizationId, template.id, copied.id);

  return { ...copied, canWrite: true };
}

/**
 * Creates `templatePage`'s sub-pages under `parentId`, each with its own content and sub-pages, depth first.
 */
async function createKbTemplateSubPages(params: {
  organizationId: string;
  ownerId: string;
  placement: KbPagePlacement;
  parentId: string;
  templatePage: KbTemplatePage;
  firstSortOrder: number;
}): Promise<KbPageListRow[]> {
  const created: KbPageListRow[] = [];
  const children = params.templatePage.children ?? [];

  for (const [index, childTemplate] of children.entries()) {
    const child = await createKbPage({
      organizationId: params.organizationId,
      ownerId: params.ownerId,
      title: childTemplate.title,
      content: '',
      plainText: '',
      origin: 'organization',
      visibility: params.placement.visibility,
      spaceId: params.placement.spaceId,
      status: 'draft',
      isTemplate: false,
      courseId: null,
      lessonId: null,
      videoAnchors: [],
      parentId: params.parentId,
      sortOrder: params.firstSortOrder + index,
      icon: childTemplate.icon
    });

    await addKbTemplatePageBlocks(child.id, childTemplate, params.ownerId);
    created.push(await refreshedKbPage(child.id));

    const grandchildren = await createKbTemplateSubPages({
      ...params,
      parentId: child.id,
      templatePage: childTemplate,
      firstSortOrder: 0
    });
    created.push(...grandchildren);
  }

  return created;
}

/**
 * Applies a built-in template: its note, icon and cover on the root page, and one sub-page per template sub-page,
 * each with its own content. With `targetKbPageId` it fills that empty page in place; otherwise it creates a new
 * page in `spaceId` or the default placement.
 */
export async function createKbPageFromBuiltInTemplateService(
  ownerId: string,
  organizationId: string,
  roleId: number,
  data: TCreateKbPageFromBuiltInTemplate
) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }

  const template = getKbBuiltInTemplateById(data.templateId);

  if (!template) {
    throw new AppError('Template not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const coverImageUrl = kbPageCoverUrl(template.coverPhotoId);
  let rootKbPageId: string;
  let childOwnerId = ownerId;
  let childPlacement: KbPagePlacement;
  let firstChildSortOrder = 0;

  if (data.targetKbPageId) {
    const target = await getTemplateTargetKbPage({
      organizationId,
      userId: ownerId,
      roleId,
      targetKbPageId: data.targetKbPageId
    });

    if (template.children?.length) {
      await assertOrganizationKbPageCreationAllowed(organizationId, ownerId);
    }

    await fillKbPageFromTemplate({
      target,
      userId: ownerId,
      title: data.keepTitle ? null : template.title,
      icon: template.icon,
      coverImageUrl,
      addBlocks: (tx) => addKbTemplatePageBlocks(target.id, template, ownerId, tx)
    });

    const child = templateChildPlacement(target, ownerId);
    rootKbPageId = target.id;
    childOwnerId = child.ownerId;
    childPlacement = child.placement;
    firstChildSortOrder = (await getMaxChildSortOrder(target.id)) + 1;
  } else {
    await assertOrganizationKbPageCreationAllowed(organizationId, ownerId);

    childPlacement = await resolveNewKbPagePlacement({
      organizationId,
      userId: ownerId,
      roleId,
      spaceId: data.spaceId
    });
    const created = await createKbPage({
      organizationId,
      ownerId,
      title: template.title,
      content: '',
      plainText: '',
      origin: 'organization',
      visibility: childPlacement.visibility,
      spaceId: childPlacement.spaceId,
      status: 'draft',
      isTemplate: false,
      courseId: null,
      lessonId: null,
      videoAnchors: [],
      parentId: null,
      sortOrder: 0,
      icon: template.icon,
      coverImageUrl
    });

    rootKbPageId = created.id;
    await addKbTemplatePageBlocks(created.id, template, ownerId);
  }

  const children = await createKbTemplateSubPages({
    organizationId,
    ownerId: childOwnerId,
    placement: childPlacement,
    parentId: rootKbPageId,
    templatePage: template,
    firstSortOrder: firstChildSortOrder
  });
  const refreshedRoot = await refreshedKbPage(rootKbPageId);

  return {
    rootKbPage: { ...refreshedRoot, canWrite: true },
    children: children.map((child) => ({ ...child, canWrite: true }))
  };
}

const KB_PAGE_PLACEMENT_FIELDS = new Set(['parentId', 'spaceId', 'sortOrder']);

/** A move or reorder leaves the page's last edit alone, so lists sorted by last edit do not jump. */
function isKbPageMoveOnly(data: TUpdateKbPage) {
  const sentFields = Object.entries(data).filter(([, value]) => value !== undefined);

  return sentFields.length > 0 && sentFields.every(([field]) => KB_PAGE_PLACEMENT_FIELDS.has(field));
}

/** The space a page moves to the top level of; only a team member may move a shared page between spaces. */
async function resolveKbPageSpaceMove(params: {
  organizationId: string;
  roleId: number;
  existing: Pick<TKbPage, 'visibility'>;
  data: TUpdateKbPage;
}) {
  if (params.data.parentId) {
    throw new AppError('Send spaceId or a parentId, not both', ErrorCodes.VALIDATION_ERROR, 400, 'parentId');
  }

  if (params.existing.visibility === 'private') {
    throw new AppError('Share a private page to move it into a space', ErrorCodes.VALIDATION_ERROR, 400, 'spaceId');
  }

  if (!isOrgTeamRole(params.roleId)) {
    throw new AppError('Only admins and tutors can add pages to a space', ErrorCodes.FORBIDDEN, 403);
  }

  return getOrganizationKbSpace(params.organizationId, params.data.spaceId!);
}

export async function updateKbPageService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TUpdateKbPage
) {
  const { kbPage: existing, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage: existing, organizationId, userId, roleId, sharePermission });

  if (data.content !== undefined && existing.origin === 'organization') {
    throw new AppError('Edit a page through its blocks', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (data.title !== undefined && data.title !== existing.title) {
    await assertKbPageNotSynced(kbPageId);
  }

  const nextContent = data.content ?? existing.content;
  const nextTitle = data.title ?? existing.title;
  const nextVideoAnchors = data.videoAnchors ?? existing.videoAnchors;
  const nextIsPinned = data.isPinned ?? existing.isPinned;
  let nextParentId = data.parentId !== undefined ? data.parentId : existing.parentId;
  const nextSortOrder = data.sortOrder ?? existing.sortOrder;
  const nextCoverImageUrl = data.coverImageUrl !== undefined ? data.coverImageUrl : existing.coverImageUrl;
  const nextIcon = data.icon !== undefined ? data.icon : existing.icon;
  const contentChanged = data.content !== undefined && data.content !== existing.content;
  let nextOwnerId = existing.ownerId;
  let nextSpaceId = existing.spaceId;

  if (data.parentId !== undefined && data.parentId !== existing.parentId) {
    if (data.parentId) {
      const parent = await getWritableParentKbPage({
        organizationId,
        userId,
        roleId,
        parentId: data.parentId
      });

      if (parent.visibility !== existing.visibility) {
        throw new AppError('Child page visibility must match parent', ErrorCodes.VALIDATION_ERROR, 400);
      }

      if (await wouldCreateCycle(kbPageId, data.parentId)) {
        throw new AppError('Cannot move page under its own descendant', ErrorCodes.VALIDATION_ERROR, 400);
      }

      if (parent.visibility !== 'private') {
        nextOwnerId = parent.ownerId;
      }

      nextSpaceId = parent.spaceId;
    }
  }

  if (data.spaceId !== undefined) {
    const targetSpace = await resolveKbPageSpaceMove({ organizationId, roleId, existing, data });
    nextSpaceId = targetSpace.id;
    nextParentId = null;
  }

  const updated = await db.transaction(async (tx) => {
    const placedSortOrder =
      data.sortOrder === undefined
        ? nextSortOrder
        : await placeKbPageAmongSiblings(
            {
              id: kbPageId,
              organizationId: existing.organizationId,
              parentId: nextParentId,
              spaceId: nextSpaceId,
              visibility: existing.visibility,
              ownerId: nextOwnerId
            },
            data.sortOrder,
            tx
          );

    const row = await updateKbPage(
      kbPageId,
      {
        title: nextTitle,
        content: nextContent,
        plainText: htmlToPlainText(nextContent),
        videoAnchors: nextVideoAnchors,
        isPinned: nextIsPinned,
        parentId: nextParentId,
        sortOrder: placedSortOrder,
        coverImageUrl: nextCoverImageUrl,
        icon: nextIcon,
        ownerId: nextOwnerId,
        spaceId: nextSpaceId,
        ...(isKbPageMoveOnly(data) ? {} : { updatedBy: userId, updatedAt: new Date().toISOString() })
      },
      tx
    );

    if (row && nextSpaceId !== existing.spaceId) {
      await cascadeKbPagePlacement(kbPageId, { visibility: existing.visibility, spaceId: nextSpaceId }, tx);
    }

    return row;
  });

  if (!updated) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  if (nextSpaceId && nextSpaceId !== existing.spaceId) {
    await ensureKbSpaceSlugs(organizationId, nextSpaceId);
  }

  if (contentChanged) {
    await insertKbPageVersion({
      kbPageId,
      oldContent: existing.content,
      newContent: nextContent,
      changedBy: userId,
      changeSource: 'manual'
    });
  }

  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return { ...kbPage, canWrite: true };
}

export async function updateKbPageVisibilityService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TUpdateKbPageVisibility
) {
  const { kbPage: existing, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage: existing, organizationId, userId, roleId, sharePermission });

  if (existing.origin !== 'organization') {
    throw new AppError('Only workspace pages can be shared', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Only team members can share pages', ErrorCodes.UNAUTHORIZED, 403);
  }

  if (existing.isTemplate) {
    throw new AppError('Templates cannot be shared', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const targetSpace = data.spaceId ? await getOrganizationKbSpace(organizationId, data.spaceId) : null;
  const placement: KbPagePlacement =
    data.visibility === 'private' || !targetSpace ? PRIVATE_PLACEMENT : { visibility: 'team', spaceId: targetSpace.id };
  const leavesPrivate = existing.visibility === 'private' && placement.visibility === 'team';
  const takenSlugs = data.slug ? await listPublicKbPageSlugsForOrganization(organizationId, kbPageId) : [];
  const nextSlug = data.slug ? resolveSlugCollision(data.slug.trim(), takenSlugs) : undefined;

  const updated = await updateKbPage(kbPageId, {
    ...placement,
    ...(leavesPrivate ? { status: 'draft' as const } : {}),
    ...(nextSlug ? { slug: nextSlug } : {}),
    parentId: existing.spaceId === placement.spaceId ? existing.parentId : null,
    updatedAt: new Date().toISOString()
  });

  if (!updated) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  await cascadeKbPagePlacement(kbPageId, { ...placement, ...(leavesPrivate ? { status: 'draft' as const } : {}) });

  if (placement.spaceId) {
    await ensureKbSpaceSlugs(organizationId, placement.spaceId);
  }

  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return { ...kbPage, canWrite: true };
}

export async function deleteKbPageService(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });
  await softDeleteKbPage(kbPageId);
  return { id: kbPageId };
}

export async function getKbPageVersionHistoryService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  endRange: number
) {
  await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  return getKbPageVersionHistory(kbPageId, endRange);
}

export async function restoreKbPageVersionService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  versionId: number
) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  const version = await getKbPageVersionById(kbPageId, versionId);

  if (!version?.newContent) {
    throw new AppError('Page version not found', ErrorCodes.KB_PAGE_VERSION_NOT_FOUND, 404);
  }

  const restoredContent = version.newContent;

  if (kbPage.origin === 'organization') {
    await assertKbPageNotSynced(kbPageId);
    await replaceKbPageText(kbPageId, restoredContent, { actorProfileId: userId });

    return getRefreshedKbPage(kbPageId);
  }

  await updateKbPage(kbPageId, {
    content: restoredContent,
    plainText: htmlToPlainText(restoredContent),
    updatedAt: new Date().toISOString()
  });

  await insertKbPageVersion({
    kbPageId,
    oldContent: kbPage.content,
    newContent: restoredContent,
    changedBy: userId,
    changeSource: 'restore'
  });

  const updatedKbPage = await getKbPageById(kbPageId);

  if (!updatedKbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return { ...updatedKbPage, canWrite: true };
}

async function getRefreshedKbPage(kbPageId: string) {
  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return { ...kbPage, canWrite: true };
}

/** Publishes a draft in a space. Readers of the space see it at once; later edits go live without a new publish. */
export async function publishKbPageService(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });
  assertKbPagePublishable(kbPage, roleId);

  if (kbPage.status !== 'published') {
    await updateKbPage(kbPageId, { status: 'published', updatedAt: new Date().toISOString() });
  }

  await ensureKbPageSlug(organizationId, kbPageId);

  return getRefreshedKbPage(kbPageId);
}

/** Moves a published page back to draft, so only the team can read it. */
export async function unpublishKbPageService(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });
  assertKbPagePublishable(kbPage, roleId);

  if (kbPage.status !== 'draft') {
    await updateKbPage(kbPageId, { status: 'draft', updatedAt: new Date().toISOString() });
  }

  return getRefreshedKbPage(kbPageId);
}

/** Hands an organization page to another admin or tutor of the same organization. */
export async function updateKbPageOwnerService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TUpdateKbPageOwner
) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });
  assertKbPagePublishable(kbPage, roleId);

  const [nextOwner] = await listActiveOrganizationRoles(organizationId, [data.ownerId]);
  if (!nextOwner || !isOrgTeamRole(nextOwner.roleId)) {
    throw new AppError('The owner must be an admin or tutor', ErrorCodes.VALIDATION_ERROR, 400, 'ownerId');
  }

  await updateKbPage(kbPageId, { ownerId: data.ownerId, updatedAt: new Date().toISOString() });

  return getRefreshedKbPage(kbPageId);
}

export async function verifyKbPageService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TVerifyKbPage
) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });
  assertKbPagePublishable(kbPage, roleId);

  const now = new Date();
  const verifiedUntil = addKbVerificationDays(now, KB_PAGE_VERIFICATION_DAYS[data.duration]);

  await updateKbPage(kbPageId, {
    verifiedAt: now.toISOString(),
    verifiedUntil: verifiedUntil.toISOString(),
    verifiedBy: userId
  });

  return getRefreshedKbPage(kbPageId);
}

export async function removeKbPageVerificationService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  const { kbPage, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });
  assertKbPagePublishable(kbPage, roleId);

  await updateKbPage(kbPageId, { verifiedAt: null, verifiedUntil: null, verifiedBy: null });

  return getRefreshedKbPage(kbPageId);
}

/** Pages the team should look at, each with the reasons it needs review. */
export async function listKbPagesNeedingReviewService(organizationId: string, roleId: number) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }

  const now = new Date();
  const expiredKbPages = await listKbPagesWithExpiredVerification(organizationId, now.toISOString());
  const outdatedCounts = await countOutdatedLessonsByKbPage(organizationId);
  const expiredIds = new Set(expiredKbPages.map((kbPage) => kbPage.id));
  const changedKbPages = await listKbPagesByIds(
    organizationId,
    [...outdatedCounts.keys()].filter((kbPageId) => !expiredIds.has(kbPageId))
  );
  const kbPages = [...changedKbPages, ...expiredKbPages].filter(
    (kbPage) => kbPage.origin === 'organization' && !kbPage.isTemplate && kbPage.spaceId
  );

  return kbPages.map((kbPage) => ({
    ...kbPage,
    reasons: kbPageReviewReasons(kbPage, now, outdatedCounts.get(kbPage.id) ?? null)
  }));
}

export async function getOrganizationKbPageUsageService(organizationId: string, ownerId: string) {
  const planName = await getOrganizationPlanName(organizationId);
  const used = await countOrganizationKbPagesByOwner(organizationId, ownerId);
  const limit = planName === PLAN.BASIC ? BASIC_ORGANIZATION_KB_PAGE_LIMIT : null;

  return {
    planName,
    used,
    limit,
    remaining: limit === null ? null : Math.max(limit - used, 0)
  };
}

export type { TKbPageOrigin, KbPageListRow };

/**
 * Copies a page with its blocks and the sub-pages the caller can read next to the original. The copy keeps the
 * original's parent, space and audience, and starts as a draft.
 */
export async function duplicateKbPageService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TDuplicateKbPage
) {
  const { kbPage: source, sharePermission } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageWriteAccess({ kbPage: source, organizationId, userId, roleId, sharePermission });

  if (source.origin !== 'organization' || source.isTemplate) {
    throw new AppError('Only workspace pages can be duplicated', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const isPrivate = source.visibility === 'private';
  const keepsParent = !isPrivate || source.ownerId === userId;
  const ownerId = isPrivate ? userId : source.ownerId;
  await assertOrganizationKbPageCreationAllowed(organizationId, ownerId);

  const canCopyChild = async (child: KbPageListRow) => {
    const childSharePermission = await getKbPageSharePermission(child.id, userId);
    const childAccess = resolveKbPageAccess({
      kbPage: child,
      organizationId,
      userId,
      roleId,
      sharePermission: childSharePermission
    });

    return childAccess.canRead;
  };
  const copied = await copyKbPageTree({
    sourceKbPageId: source.id,
    title: data.title,
    organizationId,
    ownerId,
    placement: isPrivate ? PRIVATE_PLACEMENT : { visibility: source.visibility, spaceId: source.spaceId },
    parentId: keepsParent ? source.parentId : null,
    sortOrder: source.sortOrder + 1,
    canCopyChild
  });

  const sourceTags = await getKbPageTagsForOrganization(organizationId, source.id);

  if (sourceTags.length > 0) {
    await replaceKbPageTagAssignments(
      copied.id,
      sourceTags.map((tag) => tag.id)
    );
  }

  return { ...copied, canWrite: true };
}

/**
 * The page's text as Markdown under its title. Media blocks have no text and are left out.
 */
export async function getKbPageMarkdownService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  const { kbPage } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  const body = htmlToMarkdown(kbPage.content);
  const heading = `# ${kbPage.title}`;
  const markdown = body ? `${heading}\n\n${body}\n` : `${heading}\n`;

  return { markdown };
}
