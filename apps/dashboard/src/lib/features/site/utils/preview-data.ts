import type { SiteBlockData, SiteCourseItem, SiteRenderData } from '@cio/ui/custom/site-builder';
import type { TSitePageDocument } from '@cio/utils/validation/site';
import { listBlocks } from './document-commands';
import type { SitePreviewBlockData, SitePreviewCard } from './types';

function toCourseItem(card: SitePreviewCard): SiteCourseItem {
  return {
    id: card.id,
    slug: card.slug,
    title: card.title,
    description: card.description,
    bannerImage: card.imageUrl,
    type: card.type ?? undefined,
    cost: card.cost ?? undefined,
    currency: card.currency,
    lessonCount: card.lessonCount,
    tags: card.tags.map((tag) => ({ id: tag.slug, name: tag.name, slug: tag.slug })),
    rating: card.rating ?? undefined
  };
}

function toBlockData(type: string, data: SitePreviewBlockData): SiteBlockData | undefined {
  if (data.kind === 'courses') {
    const courses = data.courses.map(toCourseItem);

    if (type === 'featured-course') return { course: courses[0] };

    if (type === 'course-catalog') return { courses, catalog: { page: 1, pageCount: 1 } };

    return { courses };
  }

  if (data.kind === 'reviews') {
    const reviews = data.reviews.map((review) => ({
      id: String(review.id),
      name: review.name,
      avatarUrl: review.avatarUrl,
      rating: review.rating,
      description: review.description,
      createdAt: new Date(review.createdAt).toISOString()
    }));
    const averageRating =
      reviews.length > 0 ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : undefined;

    return { reviews, averageRating };
  }

  if (data.kind === 'instructors') {
    return {
      instructors: data.instructors.map((instructor) => ({
        id: instructor.profileId,
        name: instructor.fullname,
        avatar: instructor.avatarUrl ?? undefined
      }))
    };
  }

  return { stats: data.stats };
}

/**
 * Maps the API's resolved data blocks onto what the page renderer reads, keyed by block id.
 */
export function toSiteRenderData(
  document: TSitePageDocument,
  data: Record<string, SitePreviewBlockData>
): SiteRenderData {
  const renderData: SiteRenderData = {};

  for (const block of listBlocks(document)) {
    const blockData = data[block.id];

    if (!blockData) continue;

    renderData[block.id] = toBlockData(block.type, blockData);
  }

  return renderData;
}

const DATA_BLOCK_TYPES = new Set([
  'course-grid',
  'course-catalog',
  'featured-course',
  'course-reviews',
  'instructor-cards',
  'live-stats'
]);

/**
 * Changes whenever a data block's configuration does, so the editor refetches resolved data only when it could differ.
 */
export function getDataBlockSignature(document: TSitePageDocument): string {
  return JSON.stringify(
    listBlocks(document)
      .filter((block) => DATA_BLOCK_TYPES.has(block.type))
      .map((block) => [block.id, block.props])
  );
}
