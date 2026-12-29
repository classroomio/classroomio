import type { MetaTagsProps } from 'svelte-meta-tags';
import { error } from '@sveltejs/kit';
import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import { safeServerApi } from '$lib/utils/services/api/server';
import { loadKbSiteLandingLink } from '$features/kb/utils/kb-site.server';
import type {
  LearningPathDetail,
  LearningPathFaqItem,
  LearningPathInstructorItem,
  LearningPathReviewItem,
  LearningPathSeriesCourse
} from '@cio/ui/custom/org-landing-page';

type GetPublicLearningPathRequest = (typeof classroomio)['learning-path']['public'][':slug']['$get'];
type GetPublicLearningPathSuccess = Extract<InferResponseType<GetPublicLearningPathRequest>, { success: true }>;
type PublicLearningPathDetail = GetPublicLearningPathSuccess['data'];
type PublicLearningPathCourse = PublicLearningPathDetail['courses'][number];

type LandingPageContent = {
  title?: string;
  description?: string;
  showCertificate?: boolean;
  goals?: string;
  skills?: string[];
  instructors?: Array<{
    id?: string | number;
    name?: string;
    role?: string;
    imgUrl?: string;
    avatarUrl?: string;
    description?: string;
    bio?: string;
    coursesNo?: number;
  }>;
  reviews?: Array<{
    id?: string | number;
    hide?: boolean;
    name?: string;
    avatar_url?: string;
    avatarUrl?: string;
    rating?: number;
    created_at?: string | number;
    description?: string;
  }>;
  showFaqs?: boolean;
  faqs?: Array<{ id?: string | number; question?: string; answer?: string }>;
  discount?: number;
  showDiscount?: boolean;
  paymentEnabled?: boolean;
};

/** Landing-page goals are stored as HTML paragraphs; the detail needs text items. */
function goalsToOutcomes(goals: string | undefined): string[] {
  if (!goals) return [];

  return goals
    .split(/<\/p>/i)
    .map((chunk) => chunk.replace(/<[^>]*>/g, '').trim())
    .filter(Boolean);
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

/** Strips real tags only (so "1 < 2" survives), then decodes entities in a single pass. */
function htmlToPlainText(html: string): string {
  return html
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
      if (entity[0] !== '#') return HTML_ENTITIES[entity.toLowerCase()] ?? match;

      const codePoint = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);

      return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function toReviewItems(reviews: LandingPageContent['reviews']): LearningPathReviewItem[] {
  return (reviews ?? [])
    .filter((review) => !review.hide && review.name)
    .map((review, index) => ({
      id: String(review.id ?? `review-${index}`),
      name: String(review.name),
      avatarUrl: review.avatarUrl ?? review.avatar_url ?? undefined,
      rating: review.rating ?? 5,
      description: review.description ?? undefined,
      createdAt: review.created_at != null ? String(review.created_at) : undefined
    }));
}

function averageRating(reviews: LearningPathReviewItem[]): number | undefined {
  if (reviews.length === 0) return undefined;

  const sum = reviews.reduce((total, review) => total + review.rating, 0);
  return Math.round((sum / reviews.length) * 10) / 10;
}

function toInstructors(
  landingInstructors: LandingPageContent['instructors'],
  courses: PublicLearningPathCourse[]
): LearningPathInstructorItem[] {
  const fromLanding = (landingInstructors ?? [])
    .filter((instructor) => instructor.name)
    .map((instructor, index) => ({
      id: String(instructor.id ?? `landing-instructor-${index}`),
      name: String(instructor.name),
      role: instructor.role ?? '',
      avatarUrl: instructor.imgUrl ?? instructor.avatarUrl ?? undefined,
      bio: instructor.description ?? instructor.bio ?? undefined,
      coursesCount: instructor.coursesNo ?? undefined
    }));

  if (fromLanding.length > 0) return fromLanding;

  const seen = new Set<string>();
  const fromCourses: LearningPathInstructorItem[] = [];
  for (const course of courses) {
    const instructor = course.instructor;
    if (!instructor?.name || seen.has(instructor.name)) continue;

    seen.add(instructor.name);
    fromCourses.push({
      id: `course-instructor-${fromCourses.length}`,
      name: instructor.name,
      role: instructor.role ?? '',
      avatarUrl: instructor.imgUrl ?? undefined
    });
  }

  return fromCourses;
}

function toSeriesCourse(course: PublicLearningPathCourse): LearningPathSeriesCourse {
  return {
    id: course.courseId,
    slug: course.courseId,
    title: course.title,
    description: course.description ?? '',
    outcomes: [],
    lessonOutlines: [],
    courseCount: 1,
    lessonCount: course.lessonsCount ?? 0,
    exerciseCount: course.exercisesCount ?? 0,
    logo: course.coverImage ?? undefined,
    cost: course.cost ?? 0,
    currency: course.currency ?? 'USD'
  };
}

function toFaqItems(faqs: LandingPageContent['faqs'], showFaqs: boolean | undefined): LearningPathFaqItem[] {
  if (!showFaqs) return [];

  return (faqs ?? [])
    .filter((faq) => faq.question && faq.answer)
    .map((faq, index) => ({
      id: String(faq.id ?? `faq-${index}`),
      question: String(faq.question),
      answer: String(faq.answer)
    }));
}

function toLearningPathDetail(
  path: PublicLearningPathDetail,
  slug: string,
  landing: LandingPageContent
): LearningPathDetail {
  const reviews = toReviewItems(landing.reviews);
  const rating = averageRating(reviews);
  const certificateDownloadable = (path.certificate as { isDownloadable?: boolean } | null)?.isDownloadable === true;
  const showCertificate = landing.showCertificate !== false;
  const outcomes = goalsToOutcomes(landing.goals);
  const series = path.courses.map(toSeriesCourse);
  const instructors = toInstructors(landing.instructors, path.courses);
  const faq = toFaqItems(landing.faqs, landing.showFaqs);

  return {
    id: path.id,
    slug,
    title: landing.title || path.name,
    description: landing.description || path.description || '',
    logo: path.coverImage ?? undefined,
    cost: path.cost ?? 0,
    currency: path.currency ?? 'USD',
    courseCount: path.courses.length,
    hasCertificate: certificateDownloadable && showCertificate,
    totalStudents: path.totalStudents ?? 0,
    rating,
    reviewsCount: reviews.length > 0 ? reviews.length : undefined,
    outcomes,
    skills: landing.skills ?? [],
    series,
    sequentialUnlock: path.sequentialUnlock,
    heroVideo: path.heroVideo ?? undefined,
    instructors,
    certificate: certificateDownloadable && showCertificate ? {} : null,
    reviews,
    faq,
    paymentEnabled: landing.paymentEnabled,
    metadata:
      landing.showDiscount || landing.discount != null
        ? { discount: landing.discount, showDiscount: landing.showDiscount }
        : undefined,
    pricing: {
      cost: path.cost ?? 0,
      currency: path.currency ?? 'USD',
      ctaHref: `/learning-paths/${slug}/enroll`
    }
  };
}

export const load = async ({ params, parent, url }) => {
  const { isOrgSite, orgSiteName, org } = await parent();

  if (!isOrgSite || !org) {
    throw error(404, 'Not found');
  }

  const organizationId = org.id;
  if (!organizationId) {
    throw error(404, 'Not found');
  }

  const siteName = orgSiteName || org.siteName;
  const [pathResult, helpSite] = await Promise.all([
    safeServerApi<GetPublicLearningPathSuccess>(() =>
      classroomio['learning-path'].public[':slug'].$get({
        param: { slug: params.slug },
        query: { organizationId }
      })
    ),
    siteName ? loadKbSiteLandingLink(siteName, org.landingpage) : null
  ]);

  if (!pathResult.ok || !pathResult.body.data) {
    throw error(404, 'Not found');
  }

  const path = pathResult.body.data;
  const landing = (path.landingPage ?? {}) as LandingPageContent;
  const detail = toLearningPathDetail(path, params.slug, landing);

  const canonicalUrl = new URL(`/learning-paths/${params.slug}`, `${url.origin}`).href;
  const pageTitle = `${detail.title} · ${org.name}`;
  const pageDescription = htmlToPlainText(detail.description);

  const pageMetaTags: MetaTagsProps = Object.freeze({
    title: pageTitle,
    description: pageDescription,
    canonical: canonicalUrl,
    openGraph: {
      type: 'website',
      title: pageTitle,
      description: pageDescription,
      url: canonicalUrl
    }
  });

  return {
    org,
    detail,
    pageMetaTags,
    helpSite
  };
};
