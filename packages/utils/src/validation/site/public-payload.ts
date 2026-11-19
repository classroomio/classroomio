import type { TSitePageAccess, TSitePageKind } from '../../constants/site';
import type { TSiteChrome } from './chrome';
import type { TSitePageDocument } from './document';
import type { TSitePageSeo } from './page';
import type { TSiteLiveStatsBlockProps } from './blocks';
import type { TSiteTheme } from './theme';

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

/**
 * What `GET /org-site/site/page` and `GET /org-site/site/preview` return in `data`.
 */
export type TPublicSitePagePayload = {
  siteId: string;
  organizationId: string;
  publishedAt: string | null;
  theme: TSiteTheme;
  chrome: TSiteChrome;
  nav: Array<{ title: string; slug: string }>;
  redirect: { toPath: string; permanent: boolean } | null;
  isNotFound: boolean;
  page: {
    id: string;
    kind: TSitePageKind;
    slug: string;
    title: string;
    seo: TSitePageSeo;
    access: TSitePageAccess;
    document: TSitePageDocument;
  } | null;
  data: Record<string, TSiteBlockData>;
};

export type TPublicSiteCourseItem = { id: string; title: string; kind: 'lesson' | 'exercise' };

export type TPublicSiteCourseSection = {
  id: string;
  title: string;
  items: TPublicSiteCourseItem[];
  standalone?: 'lesson' | 'exercise';
};

export type TPublicSiteCourseReview = {
  id: string;
  name: string;
  avatarUrl: string;
  rating: number;
  description: string;
  createdAt: number | null;
};

/**
 * One published course as its landing page shows it. Everything here is already public on today's course page; the
 * payload leaves out payment links, rosters, schedules and every other course setting.
 */
export type TPublicSiteCourse = {
  id: string;
  slug: string;
  title: string;
  description: string;
  bannerImage: string | null;
  type: string | null;
  currency: string;
  cost: number;
  discount: number;
  showDiscount: boolean;
  reward: { show: boolean; description: string } | null;
  isSelfEnrollmentOpen: boolean;
  certificateTemplateUrl: string | null;
  hasCertificate: boolean;
  requirements: string | null;
  overview: string | null;
  goals: string | null;
  skills: string[];
  tools: string[];
  instructor: {
    name: string;
    role: string | null;
    imgUrl: string | null;
    description: string | null;
    coursesNo: number | null;
  } | null;
  reviews: TPublicSiteCourseReview[];
  sectionDisplay: Record<string, boolean>;
  grouped: boolean;
  sections: TPublicSiteCourseSection[];
  publicFirstItemSlug: string | null;
};

/**
 * What `GET /org-site/site/course` returns in `data`. `course` is null when the slug is not a published course of the org.
 */
export type TPublicSiteCoursePayload = {
  organizationId: string;
  organizationName: string;
  organizationAvatarUrl: string | null;
  course: TPublicSiteCourse | null;
};

/**
 * What `GET /org-site/site/course-enrollment` returns: the viewer's relation to one course.
 */
export type TPublicSiteCourseEnrollment = {
  isSignedIn: boolean;
  isEnrolled: boolean;
};
