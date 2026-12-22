import { ROLE } from '@cio/utils/constants/roles';
import { isKbPageSynced } from '@cio/db/queries/kb';
import type { KbPageListRow, KbReaderScope } from '@cio/db/queries/kb';
import type { TKbPageSharePermission } from '@db/types';
import { AppError, ErrorCodes } from '@api/utils/errors';

export function isOrgTeamRole(roleId: number): boolean {
  return roleId === ROLE.ADMIN || roleId === ROLE.TUTOR;
}

/**
 * The reader scope for help-site and Ask AI reads: the team (admins and tutors), a signed-in member of the
 * organization, or an anonymous visitor. `roleId` is the caller's role in the organization, if any.
 */
export function resolveKbReaderScope(roleId: number | null | undefined): KbReaderScope {
  if (roleId === null || roleId === undefined) {
    return 'anonymous';
  }

  return isOrgTeamRole(roleId) ? 'team' : 'member';
}

/** Help-site reads never include team-only pages or drafts, even for the team. */
export function resolveKbSiteReaderScope(roleId: number | null | undefined): KbReaderScope {
  return roleId === null || roleId === undefined ? 'anonymous' : 'member';
}

function canMemberReadSpacePage(kbPage: KbPageListRow): boolean {
  if (kbPage.status !== 'published' || kbPage.isTemplate) {
    return false;
  }

  return kbPage.spaceVisibility === 'members' || kbPage.spaceVisibility === 'anyone';
}

export function resolveKbPageAccess(params: {
  kbPage: KbPageListRow;
  organizationId: string;
  userId: string;
  roleId: number;
  sharePermission?: TKbPageSharePermission | null;
}): { canRead: boolean; canWrite: boolean } {
  const { kbPage, organizationId, userId, roleId, sharePermission = null } = params;

  if (kbPage.organizationId !== organizationId) {
    return { canRead: false, canWrite: false };
  }

  if (kbPage.deletedAt) {
    return { canRead: kbPage.ownerId === userId, canWrite: kbPage.ownerId === userId };
  }

  if (kbPage.ownerId === userId) {
    return { canRead: true, canWrite: true };
  }

  if (kbPage.isTemplate && kbPage.origin === 'organization' && isOrgTeamRole(roleId)) {
    return { canRead: true, canWrite: false };
  }

  if (kbPage.origin === 'organization' && kbPage.visibility !== 'private') {
    if (isOrgTeamRole(roleId)) {
      return { canRead: true, canWrite: true };
    }

    return { canRead: canMemberReadSpacePage(kbPage), canWrite: false };
  }

  if (sharePermission) {
    return {
      canRead: true,
      canWrite: sharePermission === 'write'
    };
  }

  return { canRead: false, canWrite: false };
}

export function assertKbPageReadAccess(params: {
  kbPage: KbPageListRow;
  organizationId: string;
  userId: string;
  roleId: number;
  sharePermission?: TKbPageSharePermission | null;
}): { canWrite: boolean } {
  const access = resolveKbPageAccess(params);

  if (!access.canRead) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return { canWrite: access.canWrite };
}

export function assertKbPageWriteAccess(params: {
  kbPage: KbPageListRow;
  organizationId: string;
  userId: string;
  roleId: number;
  sharePermission?: TKbPageSharePermission | null;
}): void {
  const access = resolveKbPageAccess(params);

  if (!access.canWrite) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }
}

/** Anyone who can read the page may comment (org team on shared pages; owner on private). Students excluded by route scope. */
export function assertKbPageCommentAccess(params: {
  kbPage: KbPageListRow;
  organizationId: string;
  userId: string;
  roleId: number;
  sharePermission?: TKbPageSharePermission | null;
}): void {
  assertKbPageReadAccess(params);
}

export function assertKbPageThreadResolveAccess(params: {
  kbPage: KbPageListRow;
  userId: string;
  threadCreatedBy: string | null;
}): void {
  if (params.kbPage.ownerId === params.userId) {
    return;
  }

  if (params.threadCreatedBy === params.userId) {
    return;
  }

  throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
}

export function assertKbPageCommentAuthorAccess(params: { userId: string; authorId: string | null }): void {
  if (params.authorId !== params.userId) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }
}

/**
 * Synced pages are edited in their source; content writes here are refused until the page is detached.
 */
export async function assertKbPageNotSynced(kbPageId: string): Promise<void> {
  if (await isKbPageSynced(kbPageId)) {
    throw new AppError('This page syncs from a source. Detach it to edit here.', ErrorCodes.KB_PAGE_SYNCED, 409);
  }
}
