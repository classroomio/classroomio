import { AppError, ErrorCodes } from '@api/utils/errors';
import { getTagsByIds } from '@cio/db/queries/tag';
import {
  getKbPageTagsByKbPageIdsForOrganization,
  getKbPageTagsForOrganization,
  replaceKbPageTagAssignments
} from '@cio/db/queries/kb';
import { getKbPageSharePermission } from '@cio/db/queries/kb/share';
import type { TKbPageTagAssignment } from '@cio/utils/validation/kb';
import { assertKbPageReadAccess, assertKbPageWriteAccess } from './access';
import { getKbPageById } from '@cio/db/queries/kb';

function assertWorkspaceKbPageTagsAllowed(kbPage: { origin: string }) {
  if (kbPage.origin !== 'organization') {
    throw new AppError('Only workspace pages support tags', ErrorCodes.VALIDATION_ERROR, 400);
  }
}

export async function getKbPageTagsService(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const sharePermission = await getKbPageSharePermission(kbPageId, userId);
  assertKbPageReadAccess({ kbPage, organizationId, userId, roleId, sharePermission });
  assertWorkspaceKbPageTagsAllowed(kbPage);

  return getKbPageTagsForOrganization(organizationId, kbPageId);
}

export async function replaceKbPageTagsService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TKbPageTagAssignment
) {
  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const sharePermission = await getKbPageSharePermission(kbPageId, userId);
  assertKbPageWriteAccess({ kbPage, organizationId, userId, roleId, sharePermission });
  assertWorkspaceKbPageTagsAllowed(kbPage);

  const uniqueTagIds = Array.from(new Set(data.tagIds));

  if (uniqueTagIds.length > 0) {
    const validTags = await getTagsByIds(organizationId, uniqueTagIds);
    if (validTags.length !== uniqueTagIds.length) {
      throw new AppError('One or more tags are invalid', ErrorCodes.VALIDATION_ERROR, 400, 'tagIds');
    }
  }

  await replaceKbPageTagAssignments(kbPageId, uniqueTagIds);

  return getKbPageTagsForOrganization(organizationId, kbPageId);
}

export async function attachTagsToKbPages<T extends { id: string }>(
  organizationId: string,
  kbPages: T[]
): Promise<Array<T & { tags: Awaited<ReturnType<typeof getKbPageTagsByKbPageIdsForOrganization>>[string] }>> {
  const tagsByKbPageId = await getKbPageTagsByKbPageIdsForOrganization(
    organizationId,
    kbPages.map((kbPage) => kbPage.id)
  );

  return kbPages.map((kbPage) => ({
    ...kbPage,
    tags: tagsByKbPageId[kbPage.id] ?? []
  }));
}
