import { AppError, ErrorCodes } from '@api/utils/errors';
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
  listKbPageTemplates,
  listPublicKbPageSlugsForOrganization,
  listTrashedKbPages,
  restoreKbPage,
  softDeleteKbPage,
  updateKbPage,
  wouldCreateCycle,
  cascadeKbPageVisibility,
  ensurePublicSlugsForSubtree,
  type KbPageListRow,
  type SidebarKbPageRow
} from '@cio/db/queries/kb';
import { selectKbPageViewTotals } from '@cio/db/queries/marketing';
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
  getOrganizationMemberIdByOrgAndProfile
} from '@cio/db/queries/organization';
import { verifyLessonBelongsToCourse } from '@cio/core/services/agent/chat-context';
import { copyKbPageBlocks, createKbPageBlock } from '@cio/core/services/block/kb-page-block';
import { db } from '@cio/db/drizzle';
import { BASIC_ORGANIZATION_KB_PAGE_LIMIT, PLAN } from '@cio/utils/plans/constants';
import type {
  TCreateKbPage,
  TCreateKbPageFromCourseTemplate,
  TCreateKbPageFromTemplate,
  TListKbPagesQuery,
  TKbPageOrigin,
  TReplaceKbPageShares,
  TUpdateKbPage,
  TUpdateKbPageVisibility
} from '@cio/utils/validation/kb';
import { resolveSlugCollision, slugifyTitle } from '@cio/utils/validation/shared/slug';
import { getCourseTemplateById } from '@cio/utils/constants/kb-page-course-templates';
import type { TPlan } from '@db/types';
import { assertKbPageWriteAccess, isOrgTeamRole, resolveKbPageAccess } from './access';

/**
 * Starts an organization page's block list with one Note holding `html`. Lesson notes keep their text body instead.
 */
async function addKbPageNoteBlock(kbPageId: string, html: string, actorProfileId: string) {
  if (!html) return;

  await createKbPageBlock(kbPageId, { type: 'note', data: {}, content: html }, { actorProfileId });
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function getOrganizationPlanName(orgId: string): Promise<TPlan> {
  const activePlan = await getActiveOrganizationPlan(orgId);
  const planName = activePlan?.planName;

  if (planName === PLAN.EARLY_ADOPTER || planName === PLAN.ENTERPRISE || planName === PLAN.BASIC) {
    return planName;
  }

  return 'BASIC';
}

async function getOrganizationKbPageDefaultVisibility(organizationId: string): Promise<'private' | 'team'> {
  const organization = await getOrganizationById(organizationId);
  const defaultVisibility = organization?.settings?.kb?.defaultVisibility;

  return defaultVisibility === 'team' ? 'team' : 'private';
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

  return {
    ...kbPage,
    canWrite: access.canWrite
  };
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

  const sidebarKbPages = kbPages.map((kbPage) =>
    mapSidebarKbPage(kbPage, organizationId, userId, roleId, sharePermissions)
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

export async function getKbPageService(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const { kbPage, canWrite } = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  const children = await listKbPageChildren(kbPageId);
  const favorited = await isKbPageFavorited(userId, kbPageId);
  const viewRows = await selectKbPageViewTotals(organizationId, [kbPageId]);
  const publicPageViews = viewRows.find((row) => row.kbPageId === kbPageId)?.views ?? 0;

  return { ...kbPage, canWrite, children, isFavorited: favorited, publicPageViews };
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
  let visibility: 'private' | 'team' | 'public' =
    data.origin === 'organization' ? await getOrganizationKbPageDefaultVisibility(data.organizationId) : 'private';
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

    visibility = parent.visibility;
    kbPageOwnerId = parent.visibility === 'team' ? parent.ownerId : ownerId;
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
    visibility,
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

async function copyTemplateKbPageTree(params: {
  sourceKbPageId: string;
  organizationId: string;
  ownerId: string;
  visibility: 'private' | 'team' | 'public';
  parentId?: string | null;
  sortOrder?: number;
}): Promise<KbPageListRow> {
  const source = await getKbPageById(params.sourceKbPageId);

  if (!source) {
    throw new AppError('Template not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const kbPage = await createKbPage({
    organizationId: params.organizationId,
    ownerId: params.ownerId,
    title: source.title,
    content: source.content,
    plainText: source.plainText,
    origin: 'organization',
    visibility: params.visibility,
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

  for (const [index, child] of children.entries()) {
    await copyTemplateKbPageTree({
      sourceKbPageId: child.id,
      organizationId: params.organizationId,
      ownerId: params.ownerId,
      visibility: params.visibility,
      parentId: kbPage.id,
      sortOrder: index
    });
  }

  const refreshed = await getKbPageById(kbPage.id);

  if (!refreshed) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return refreshed;
}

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

  await assertOrganizationKbPageCreationAllowed(organizationId, ownerId);

  const visibility = await getOrganizationKbPageDefaultVisibility(organizationId);
  const copied = await copyTemplateKbPageTree({
    sourceKbPageId: template.id,
    organizationId,
    ownerId,
    visibility
  });

  const templateTags = await getKbPageTagsForOrganization(organizationId, template.id);

  if (templateTags.length > 0) {
    await replaceKbPageTagAssignments(
      copied.id,
      templateTags.map((tag) => tag.id)
    );
  }

  return { ...copied, canWrite: true };
}

export async function createKbPageFromCourseTemplateService(
  ownerId: string,
  organizationId: string,
  roleId: number,
  data: TCreateKbPageFromCourseTemplate
) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }

  const template = getCourseTemplateById(data.templateId);

  if (!template) {
    throw new AppError('Template not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  await assertOrganizationKbPageCreationAllowed(organizationId, ownerId);

  const visibility = await getOrganizationKbPageDefaultVisibility(organizationId);
  const plainText = htmlToPlainText(template.introHtml ?? '');

  const rootKbPage = await createKbPage({
    organizationId,
    ownerId,
    title: template.title,
    content: template.introHtml ?? '',
    plainText,
    origin: 'organization',
    visibility,
    isTemplate: false,
    courseId: null,
    lessonId: null,
    videoAnchors: [],
    parentId: null,
    sortOrder: 0
  });

  await addKbPageNoteBlock(rootKbPage.id, template.introHtml ?? '', ownerId);

  const children: KbPageListRow[] = [];

  for (const [index, moduleTitle] of template.modules.entries()) {
    const child = await createKbPage({
      organizationId,
      ownerId,
      title: moduleTitle,
      content: '',
      plainText: '',
      origin: 'organization',
      visibility,
      isTemplate: false,
      courseId: null,
      lessonId: null,
      videoAnchors: [],
      parentId: rootKbPage.id,
      sortOrder: index
    });

    const refreshedChild = await getKbPageById(child.id);

    if (refreshedChild) {
      children.push(refreshedChild);
    }
  }

  const refreshedRoot = await getKbPageById(rootKbPage.id);

  if (!refreshedRoot) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return {
    rootKbPage: { ...refreshedRoot, canWrite: true },
    children: children.map((child) => ({ ...child, canWrite: true }))
  };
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

  const nextContent = data.content ?? existing.content;
  const nextTitle = data.title ?? existing.title;
  const nextVideoAnchors = data.videoAnchors ?? existing.videoAnchors;
  const nextIsPinned = data.isPinned ?? existing.isPinned;
  const nextParentId = data.parentId !== undefined ? data.parentId : existing.parentId;
  const nextSortOrder = data.sortOrder ?? existing.sortOrder;
  const nextCoverImageUrl = data.coverImageUrl !== undefined ? data.coverImageUrl : existing.coverImageUrl;
  const nextIcon = data.icon !== undefined ? data.icon : existing.icon;
  const contentChanged = data.content !== undefined && data.content !== existing.content;
  let nextOwnerId = existing.ownerId;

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

      if (parent.visibility === 'team') {
        nextOwnerId = parent.ownerId;
      }
    }
  }

  const updated = await updateKbPage(kbPageId, {
    title: nextTitle,
    content: nextContent,
    plainText: htmlToPlainText(nextContent),
    videoAnchors: nextVideoAnchors,
    isPinned: nextIsPinned,
    parentId: nextParentId,
    sortOrder: nextSortOrder,
    coverImageUrl: nextCoverImageUrl,
    icon: nextIcon,
    ownerId: nextOwnerId,
    updatedAt: new Date().toISOString()
  });

  if (!updated) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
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

  let nextSlug = existing.slug ?? null;

  if (data.visibility === 'public') {
    const takenSlugs = await listPublicKbPageSlugsForOrganization(organizationId, kbPageId);
    const requestedSlug = data.slug?.trim();
    const baseSlug = requestedSlug || slugifyTitle(existing.title);
    nextSlug = resolveSlugCollision(baseSlug, takenSlugs);
  }

  const updated = await updateKbPage(kbPageId, {
    visibility: data.visibility,
    ...(data.visibility === 'public' ? { slug: nextSlug ?? undefined } : {}),
    updatedAt: new Date().toISOString()
  });

  if (!updated) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  await cascadeKbPageVisibility(kbPageId, data.visibility);

  if (data.visibility === 'public') {
    await ensurePublicSlugsForSubtree(organizationId, kbPageId);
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

  if (kbPage.origin === 'organization') {
    throw new AppError('Restore a page block by block', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const version = await getKbPageVersionById(kbPageId, versionId);

  if (!version?.newContent) {
    throw new AppError('Page version not found', ErrorCodes.KB_PAGE_VERSION_NOT_FOUND, 404);
  }

  const restoredContent = version.newContent;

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
