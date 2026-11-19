import type { TSitePageKind } from '@cio/utils/constants/site';
import type {
  TPublicSiteCourse,
  TSiteChrome,
  TSitePageDocument,
  TSitePageSeo,
  TSiteTheme
} from '@cio/utils/validation/site';
import type { SiteRenderData } from '@cio/ui/custom/site-builder';

export interface SiteViewOrg {
  id: string;
  name: string;
  logoUrl?: string;
}

export interface SiteViewTracking {
  kind: 'landing' | 'course';
  courseId?: string;
}

export interface SiteViewPage {
  id: string;
  kind: TSitePageKind;
  slug: string;
  title: string;
  seo: TSitePageSeo;
  access: 'public' | 'learners';
  isNotFound: boolean;
  document: TSitePageDocument;
}

export interface SiteViewData {
  org: SiteViewOrg;
  chrome: TSiteChrome;
  theme: TSiteTheme;
  page: SiteViewPage;
  renderData: SiteRenderData;
  course: TPublicSiteCourse | null;
  tracking: SiteViewTracking | null;
  origin: string;
  jsonLd: string;
}

export type SessionResponse = {
  user: { id: string; name?: string | null; email?: string | null; image?: string | null } | null;
  orgRoles?: Record<string, number>;
} | null;

export type SiteAuthStatus = 'loading' | 'anonymous' | 'signed-in';

export type SiteFormSubmissionBody = {
  fields: Record<string, string | boolean>;
  cio_website?: string;
};
