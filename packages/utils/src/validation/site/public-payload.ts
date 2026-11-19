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
