import { blockHasLocalizedContent, listBlockMedia, withBlockMedia } from '@cio/utils/validation/block';
import { KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import type { LessonBlock } from '@cio/core/services/block/block-view';
import type { KbPageListRow } from '@cio/db/queries/kb';
import type { TKbSpace } from '@db/types';
import { kbPageReviewReasons } from '@api/services/kb/verification';

export function toPublicKbSpace(space: TKbSpace) {
  return {
    id: space.id,
    name: space.name,
    icon: space.icon,
    visibility: space.visibility,
    sortOrder: space.sortOrder,
    createdAt: space.createdAt,
    updatedAt: space.updatedAt
  };
}

export function toPublicKbPage(kbPage: KbPageListRow, canWrite: boolean, now: Date) {
  const reviewReasons = kbPage.spaceId ? kbPageReviewReasons(kbPage, now) : [];

  return {
    id: kbPage.id,
    title: kbPage.title,
    icon: kbPage.icon,
    coverImageUrl: kbPage.coverImageUrl,
    slug: kbPage.slug,
    status: kbPage.status,
    isPrivate: kbPage.visibility === 'private',
    spaceId: kbPage.spaceId,
    spaceName: kbPage.spaceName,
    parentId: kbPage.parentId,
    sortOrder: kbPage.sortOrder,
    owner: { id: kbPage.ownerId, fullname: kbPage.ownerFullname },
    verifiedAt: kbPage.verifiedAt,
    verifiedUntil: kbPage.verifiedUntil,
    verifiedBy: kbPage.verifiedBy,
    needsReview: reviewReasons.length > 0,
    reviewReasons,
    canWrite,
    createdAt: kbPage.createdAt,
    updatedAt: kbPage.updatedAt,
    deletedAt: kbPage.deletedAt
  };
}

function withoutStorageKey(media: Record<string, unknown>) {
  const { key: _storageKey, ...rest } = media;

  return rest;
}

/** Drops the storage key from every media item in a block, including media nested in tabs or galleries. */
function withoutMediaStorageKeys(type: string, data: Record<string, unknown>) {
  const publicMedia = listBlockMedia(type, data).map((item) => withoutStorageKey(item.data));

  return withBlockMedia(type, data, publicMedia);
}

export function toPublicKbBlock(block: LessonBlock) {
  const data = withoutMediaStorageKeys(block.type, block.data as Record<string, unknown>);
  const content = blockHasLocalizedContent(block.type) ? (block.contents[KB_PAGE_BLOCK_LOCALE] ?? '') : null;

  return {
    id: block.id,
    placementId: block.placementId,
    type: block.type,
    position: block.position,
    version: block.version,
    data,
    content
  };
}
