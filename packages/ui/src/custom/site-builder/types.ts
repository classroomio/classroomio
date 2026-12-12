import type { Snippet } from 'svelte';
import type { TSiteBlockPropsByType, TSiteBlockType, TSiteLink } from '@cio/utils/validation/site';

import type {
  CourseChipSections,
  CourseCurriculum,
  CourseInfoBlocks,
  CourseInstructor,
  CourseItem,
  CourseLandingPageLabels,
  CoursePricing,
  CourseReviewItem,
  CourseSocialProof,
  LandingPageHero,
  OrgLandingPageLabels
} from '../org-landing-page/types';
import type { SiteLabelStrings } from './labels';

export type SiteBlockProps<TType extends TSiteBlockType> = {
  id: string;
  props: TSiteBlockPropsByType[TType];
  variant?: string;
};

export type SiteInstructorItem = {
  id: string;
  name: string;
  role?: string;
  company?: string;
  avatar?: string;
  bio?: string;
};

export type SitePostItem = {
  id: string;
  slug: string;
  title: string;
  excerpt?: string;
  cover?: string;
  readMinutes?: number;
  author?: string;
  date?: string;
};

export type SiteCatalogQuery = {
  search?: string;
  type?: string;
  pricing?: 'free' | 'paid';
  tag?: string;
};

export type SiteCourseItem = CourseItem & { rating?: number; chips?: string[] };

/** Resolved data for one data block, keyed by block id in {@link SiteRenderData}. The app resolves it; the renderer never fetches. */
export type SiteBlockData = {
  courses?: SiteCourseItem[];
  course?: SiteCourseItem;
  hasMore?: boolean;
  reviews?: CourseReviewItem[];
  averageRating?: number;
  instructors?: SiteInstructorItem[];
  stats?: Partial<Record<'learners' | 'courses' | 'certificates' | 'rating', number>>;
  posts?: SitePostItem[];
  catalog?: {
    query?: SiteCatalogQuery;
    page: number;
    pageCount: number;
    tags?: { slug: string; name: string }[];
    types?: { value: string; label: string }[];
    action?: string;
  };
};

export type SiteRenderData = Record<string, SiteBlockData | undefined>;

/** Data the course-template blocks read on a `/course/[slug]` page. */
export type SiteCourseTemplateData = {
  course: CourseItem;
  hero: LandingPageHero;
  socialProof: CourseSocialProof;
  info: CourseInfoBlocks;
  curriculum: CourseCurriculum;
  chips?: CourseChipSections;
  instructor: CourseInstructor;
  reviews: { items: CourseReviewItem[]; averageRating?: number };
  pricing: CoursePricing;
  facts?: Partial<Record<'type' | 'level' | 'duration' | 'lessons' | 'students' | 'certificate', string>>;
};

export type SiteFormStatus = 'idle' | 'submitting' | 'success' | 'error';

/** How the app wires the Form block: where it posts and how its state is shown. */
export type SiteFormBinding = {
  action: (blockId: string) => string;
  onSubmit?: (blockId: string, event: SubmitEvent) => void;
  status?: (blockId: string) => SiteFormStatus;
  honeypotName?: string;
};

export type SiteLabels = Partial<SiteLabelStrings> & {
  landing?: OrgLandingPageLabels;
  course?: CourseLandingPageLabels;
};

export type SiteLinkResolver = (link: TSiteLink) => string | undefined;

export type SiteAuthSlot = Snippet;
