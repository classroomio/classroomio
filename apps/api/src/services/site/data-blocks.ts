import {
  countSitePublicCourses,
  getSiteLiveStatCounts,
  listSiteCourseTags,
  listSitePickedPublicCourses,
  listSitePublicCourseReviews,
  listSitePublicCourses,
  listSitePublicCoursesBySlugs,
  listSitePublicInstructors,
  type TSitePublicCourse,
  type TSitePublicCourseReviews
} from '@cio/db/queries/site';
import type { TSiteCourseQuery, TSiteLiveStatsBlockProps, TSitePageDocument } from '@cio/utils/validation/site';

import { listDocumentBlocks } from './draft';

const CATALOG_COURSES_MAX = 200;
const REVIEWS_PER_COURSE_MAX = 12;

export type TSitePublicCard = {
  id: string;
  slug: string;
  title: string;
  description: string;
  imageUrl: string | null;
  type: string | null;
  cost: number | null;
  currency: string;
  lessonCount: number;
  tags: Array<{ name: string; slug: string }>;
  rating: number | null;
  reviewCount: number;
};

export type TSiteBlockData =
  | { kind: 'courses'; courses: TSitePublicCard[] }
  | {
      kind: 'reviews';
      reviews: Array<{
        id: number;
        name: string;
        avatarUrl: string;
        rating: number;
        description: string;
        createdAt: number;
        courseSlug: string;
        courseTitle: string;
      }>;
    }
  | { kind: 'instructors'; instructors: Array<{ profileId: string; fullname: string; avatarUrl: string | null }> }
  | { kind: 'stats'; stats: Partial<Record<TSiteLiveStatsBlockProps['metrics'][number], number>> };

type TCourseGridQuery = Pick<TSiteCourseQuery, 'source' | 'tag' | 'type' | 'sort' | 'limit'>;

function averageRating(reviews: TSitePublicCourseReviews['reviews']) {
  const visibleReviews = (reviews ?? []).filter((review) => !review.hide);

  if (visibleReviews.length === 0) return { rating: null, reviewCount: 0 };

  const total = visibleReviews.reduce((sum, review) => sum + review.rating, 0);

  return { rating: Math.round((total / visibleReviews.length) * 10) / 10, reviewCount: visibleReviews.length };
}

/**
 * Resolves every data block of a document in as few queries as possible: one per distinct course query, one shared
 * tag lookup, one review read when a block needs ratings or reviews, and one each for instructors and live stats.
 * Returns the data keyed by block id. Hand-picked courses are read live, so they are not versioned by a publish.
 */
export async function resolveSiteBlockData(
  orgId: string,
  pageId: string,
  document: TSitePageDocument
): Promise<Record<string, TSiteBlockData>> {
  const blocks = listDocumentBlocks(document);
  const grids = blocks.filter((block) => block.type === 'course-grid');
  const catalogs = blocks.filter((block) => block.type === 'course-catalog');
  const featured = blocks.filter((block) => block.type === 'featured-course');
  const reviewBlocks = blocks.filter((block) => block.type === 'course-reviews');
  const instructorBlocks = blocks.filter((block) => block.type === 'instructor-cards');
  const statBlocks = blocks.filter((block) => block.type === 'live-stats');
  const data: Record<string, TSiteBlockData> = {};

  if (
    grids.length +
      catalogs.length +
      featured.length +
      reviewBlocks.length +
      instructorBlocks.length +
      statBlocks.length ===
    0
  ) {
    return data;
  }

  const gridQueries = new Map<string, TCourseGridQuery>();
  let hasPickedGrid = false;

  for (const block of grids) {
    const query = (block.props as { query: TCourseGridQuery }).query;

    if (query.source === 'picked') {
      hasPickedGrid = true;

      continue;
    }

    gridQueries.set(JSON.stringify([query.source, query.tag, query.type, query.sort, query.limit]), query);
  }

  const featuredSlugs = [
    ...new Set(featured.map((block) => (block.props as { courseSlug?: string }).courseSlug).filter(Boolean) as string[])
  ];
  const needsDefaultFeatured = featured.some((block) => !(block.props as { courseSlug?: string }).courseSlug);
  const needsReviews =
    reviewBlocks.length > 0 ||
    statBlocks.some((block) => (block.props as { metrics: string[] }).metrics.includes('rating')) ||
    grids.some((block) => (block.props as { query: TSiteCourseQuery }).query.fields.includes('rating')) ||
    catalogs.length > 0;
  const instructorLimit = Math.max(0, ...instructorBlocks.map((block) => (block.props as { limit: number }).limit));

  const gridEntries = [...gridQueries.entries()];
  const [
    pickedRows,
    gridResults,
    catalogCourses,
    featuredCourses,
    defaultFeatured,
    allReviews,
    instructors,
    liveCounts,
    courseTotal
  ] = await Promise.all([
    hasPickedGrid ? listSitePickedPublicCourses(pageId, orgId) : [],
    Promise.all(gridEntries.map(([, query]) => listSitePublicCourses(orgId, query))),
    catalogs.length > 0
      ? listSitePublicCourses(orgId, { source: 'all', sort: 'featured', limit: CATALOG_COURSES_MAX })
      : [],
    listSitePublicCoursesBySlugs(orgId, featuredSlugs),
    needsDefaultFeatured ? listSitePublicCourses(orgId, { source: 'featured', sort: 'featured', limit: 1 }) : [],
    needsReviews ? listSitePublicCourseReviews(orgId, undefined) : [],
    instructorLimit > 0 ? listSitePublicInstructors(orgId, instructorLimit) : [],
    statBlocks.length > 0 ? getSiteLiveStatCounts(orgId) : { learners: 0, certificates: 0 },
    statBlocks.length > 0 ? countSitePublicCourses(orgId) : 0
  ]);

  const queryResults = new Map(gridEntries.map(([key], index) => [key, gridResults[index]]));
  const allCourses = new Map<string, TSitePublicCourse>();

  [...pickedRows, ...gridResults.flat(), ...catalogCourses, ...featuredCourses, ...defaultFeatured].forEach((course) =>
    allCourses.set(course.id, course)
  );

  const tags = await listSiteCourseTags(orgId, [...allCourses.keys()]);
  const reviewsBySlug = new Map(allReviews.map((entry) => [entry.courseSlug, entry]));

  const toCard = (course: TSitePublicCourse): TSitePublicCard => ({
    id: course.id,
    slug: course.slug,
    title: course.title,
    description: course.description,
    imageUrl: course.imageUrl,
    type: course.type,
    cost: course.cost,
    currency: course.currency,
    lessonCount: course.lessonCount,
    tags: tags.filter((tag) => tag.courseId === course.id).map(({ name, slug }) => ({ name, slug })),
    ...averageRating(reviewsBySlug.get(course.slug)?.reviews ?? null)
  });

  for (const block of grids) {
    const query = (block.props as { query: TCourseGridQuery }).query;
    const courses =
      query.source === 'picked'
        ? pickedRows.filter((row) => row.blockId === block.id)
        : (queryResults.get(JSON.stringify([query.source, query.tag, query.type, query.sort, query.limit])) ?? []);

    data[block.id] = { kind: 'courses', courses: courses.map(toCard) };
  }

  for (const block of catalogs) data[block.id] = { kind: 'courses', courses: catalogCourses.map(toCard) };

  for (const block of featured) {
    const courseSlug = (block.props as { courseSlug?: string }).courseSlug;
    const course = courseSlug ? featuredCourses.find((candidate) => candidate.slug === courseSlug) : defaultFeatured[0];

    data[block.id] = { kind: 'courses', courses: course ? [toCard(course)] : [] };
  }

  for (const block of reviewBlocks) {
    const props = block.props as { courseSlug?: string; limit: number };
    const entries = props.courseSlug ? allReviews.filter((entry) => entry.courseSlug === props.courseSlug) : allReviews;
    const reviews = entries
      .flatMap((entry) =>
        (entry.reviews ?? [])
          .filter((review) => !review.hide)
          .slice(0, REVIEWS_PER_COURSE_MAX)
          .map((review) => ({
            id: review.id,
            name: review.name,
            avatarUrl: review.avatar_url,
            rating: review.rating,
            description: review.description,
            createdAt: review.created_at,
            courseSlug: entry.courseSlug,
            courseTitle: entry.courseTitle
          }))
      )
      .sort((first, second) => second.createdAt - first.createdAt)
      .slice(0, props.limit);

    data[block.id] = { kind: 'reviews', reviews };
  }

  for (const block of instructorBlocks) {
    const props = block.props as { limit: number };

    data[block.id] = { kind: 'instructors', instructors: instructors.slice(0, props.limit) };
  }

  const ratedCourses = allReviews.map((entry) => averageRating(entry.reviews)).filter((entry) => entry.reviewCount > 0);
  const totalReviewCount = ratedCourses.reduce((sum, entry) => sum + entry.reviewCount, 0);
  const overallRating =
    totalReviewCount === 0
      ? undefined
      : Math.round(
          (ratedCourses.reduce((sum, entry) => sum + (entry.rating ?? 0) * entry.reviewCount, 0) / totalReviewCount) *
            10
        ) / 10;

  for (const block of statBlocks) {
    const metrics = (block.props as { metrics: TSiteLiveStatsBlockProps['metrics'] }).metrics;
    const available = {
      learners: liveCounts.learners,
      courses: courseTotal,
      certificates: liveCounts.certificates,
      rating: overallRating
    };
    const stats: Partial<Record<(typeof metrics)[number], number>> = {};

    for (const metric of metrics) {
      const value = available[metric];

      if (value !== undefined) stats[metric] = value;
    }

    data[block.id] = { kind: 'stats', stats };
  }

  return data;
}
