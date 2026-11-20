import type { SiteBlockData, SiteCourseItem, SitePostItem, SiteRenderData } from '@cio/ui/custom/site-builder';
import type {
  TSiteBlockData,
  TSiteCourseCatalogBlockProps,
  TSitePageDocument,
  TSitePublicCard,
  TSitePublicPostCard
} from '@cio/utils/validation/site';

import { listDocumentBlocks } from './document';

function toCourseItem(card: TSitePublicCard): SiteCourseItem {
  return {
    id: card.id,
    slug: card.slug,
    title: card.title,
    description: card.description,
    bannerImage: card.imageUrl,
    type: card.type ?? undefined,
    cost: card.cost ?? 0,
    currency: card.currency,
    lessonCount: card.lessonCount,
    tags: card.tags.map((tag) => ({ id: tag.slug, name: tag.name, slug: tag.slug })),
    rating: card.rating ?? undefined
  };
}

export function toPostItem(card: TSitePublicPostCard): SitePostItem {
  return {
    id: card.id,
    slug: card.slug,
    title: card.title,
    excerpt: card.excerpt ?? undefined,
    cover: card.cover?.url,
    readMinutes: card.readMinutes,
    author: card.authorName ?? undefined,
    date: card.publishedAt ?? undefined
  };
}

function readList(searchParams: URLSearchParams, ...names: string[]): string[] {
  return names
    .flatMap((name) => (searchParams.get(name) ?? '').split(','))
    .map((value) => value.trim())
    .filter(Boolean);
}

function humanizeType(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase().replace(/_/g, ' ');
}

function toCatalogData(
  cards: TSitePublicCard[],
  props: Partial<TSiteCourseCatalogBlockProps>,
  searchParams: URLSearchParams,
  pathname: string
): SiteBlockData {
  const search = searchParams.get('q')?.trim() || searchParams.get('search')?.trim() || undefined;
  const typeFilter = readList(searchParams, 'type', 'types');
  const tagFilter = readList(searchParams, 'tag', 'tags');
  const type = typeFilter[0];
  const pricingParam = searchParams.get('pricing');
  const pricing = pricingParam === 'free' || pricingParam === 'paid' ? pricingParam : undefined;
  const tag = tagFilter[0];
  const pageSize = props.pageSize ?? 12;
  const requestedPage = Number(searchParams.get('page'));

  const matches = cards.filter((card) => {
    if (search && !(card.title + ' ' + card.description).toLowerCase().includes(search.toLowerCase())) return false;
    if (typeFilter.length > 0 && !typeFilter.includes(card.type ?? '')) return false;
    if (pricing === 'free' && card.cost) return false;
    if (pricing === 'paid' && !card.cost) return false;
    if (tagFilter.length > 0 && !card.tags.some((candidate) => tagFilter.includes(candidate.slug))) return false;

    return true;
  });

  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 ? Math.min(requestedPage, pageCount) : 1;
  const tags = new Map(cards.flatMap((card) => card.tags).map((entry) => [entry.slug, entry.name]));
  const types = [...new Set(cards.map((card) => card.type).filter((value): value is string => Boolean(value)))];

  return {
    courses: matches.slice((page - 1) * pageSize, page * pageSize).map(toCourseItem),
    catalog: {
      query: { search, type, pricing, tag },
      page,
      pageCount,
      tags: [...tags].map(([slug, name]) => ({ slug, name })),
      types: types.map((value) => ({ value, label: humanizeType(value) })),
      action: pathname
    }
  };
}

function toBlockData(data: TSiteBlockData): SiteBlockData {
  switch (data.kind) {
    case 'courses':
      return { courses: data.courses.map(toCourseItem) };
    case 'reviews': {
      const ratings = data.reviews.map((review) => review.rating);

      return {
        reviews: data.reviews.map((review) => ({
          id: String(review.id),
          name: review.name,
          avatarUrl: review.avatarUrl || undefined,
          rating: review.rating,
          description: review.description,
          createdAt: new Date(review.createdAt).toISOString()
        })),
        averageRating:
          ratings.length > 0 ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length : undefined
      };
    }
    case 'posts':
      return { posts: data.posts.map(toPostItem) };
    case 'instructors':
      return {
        instructors: data.instructors.map((instructor) => ({
          id: instructor.profileId,
          name: instructor.fullname,
          avatar: instructor.avatarUrl ?? undefined
        }))
      };
    case 'stats':
      return { stats: data.stats };
  }
}

/**
 * Turns the resolved data blocks the API returns into the shape the renderer reads. Featured-course blocks take the
 * first course, and a catalogue block filters and paginates its course list from the request's query string.
 */
export function mapSiteBlockData(
  document: TSitePageDocument,
  data: Record<string, TSiteBlockData>,
  searchParams: URLSearchParams,
  pathname: string
): SiteRenderData {
  const result: SiteRenderData = {};

  for (const block of listDocumentBlocks(document)) {
    const blockData = data[block.id];

    if (!blockData) continue;

    if (block.type === 'featured-course') {
      result[block.id] =
        blockData.kind === 'courses' && blockData.courses[0] ? { course: toCourseItem(blockData.courses[0]) } : {};

      continue;
    }

    if (block.type === 'course-catalog' && blockData.kind === 'courses') {
      result[block.id] = toCatalogData(
        blockData.courses,
        block.props as Partial<TSiteCourseCatalogBlockProps>,
        searchParams,
        pathname
      );

      continue;
    }

    result[block.id] = toBlockData(blockData);
  }

  return result;
}
