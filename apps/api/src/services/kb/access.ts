import { ROLE } from '@cio/utils/constants/roles';
import type { KbPageListRow } from '@cio/db/queries/kb';
import type { TKbPageSharePermission } from '@db/types';
import { AppError, ErrorCodes } from '@api/utils/errors';

export function isOrgTeamRole(roleId: number): boolean {
  return roleId === ROLE.ADMIN || roleId === ROLE.TUTOR;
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
    return {
      canRead: true,
      canWrite: isOrgTeamRole(roleId)
    };
  }

  if (kbPage.origin === 'organization' && kbPage.visibility === 'public') {
    return { canRead: true, canWrite: false };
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
