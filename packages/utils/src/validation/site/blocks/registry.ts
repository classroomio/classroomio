import * as z from 'zod';

import { siteHeadingBlock } from './heading';
import { siteRichTextBlock } from './rich-text';
import { siteButtonGroupBlock } from './button-group';
import { siteImageBlock } from './image';
import { siteVideoBlock } from './video';
import { siteIconListBlock } from './icon-list';
import { siteEyebrowBlock } from './eyebrow';
import { siteHeroBlock } from './hero';
import { siteAnnouncementBlock } from './announcement';
import { siteLogoStripBlock } from './logo-strip';
import { siteStatsBlock } from './stats';
import { siteFeatureGridBlock } from './feature-grid';
import { siteBentoBlock } from './bento';
import { siteStepsBlock } from './steps';
import { siteTestimonialsBlock } from './testimonials';
import { siteFaqBlock } from './faq';
import { siteCtaBandBlock } from './cta-band';
import { sitePricingTableBlock } from './pricing-table';
import { siteComparisonBlock } from './comparison';
import { siteTeamBlock } from './team';
import { siteFormBlock } from './form';
import { siteEmbedBlock } from './embed';
import { siteHtmlBlock } from './html';
import { siteCourseGridBlock } from './course-grid';
import { siteCourseCatalogBlock } from './course-catalog';
import { siteFeaturedCourseBlock } from './featured-course';
import { siteCourseReviewsBlock } from './course-reviews';
import { siteInstructorCardsBlock } from './instructor-cards';
import { siteLiveStatsBlock } from './live-stats';
import { sitePostsBlock } from './posts';
import { siteCourseHeroBlock } from './course-hero';
import { siteCourseCurriculumBlock } from './course-curriculum';
import { siteCoursePricingBlock } from './course-pricing';
import { siteCourseInstructorBlock } from './course-instructor';
import { siteCourseReviewsSectionBlock } from './course-reviews-section';
import { siteCourseChipsBlock } from './course-chips';
import { siteCourseInfoBlock } from './course-info';
import { siteCourseGlanceBlock } from './course-glance';

export const SITE_BLOCK_DEFINITIONS = {
  heading: siteHeadingBlock,
  'rich-text': siteRichTextBlock,
  'button-group': siteButtonGroupBlock,
  image: siteImageBlock,
  video: siteVideoBlock,
  'icon-list': siteIconListBlock,
  eyebrow: siteEyebrowBlock,
  hero: siteHeroBlock,
  announcement: siteAnnouncementBlock,
  'logo-strip': siteLogoStripBlock,
  stats: siteStatsBlock,
  'feature-grid': siteFeatureGridBlock,
  bento: siteBentoBlock,
  steps: siteStepsBlock,
  testimonials: siteTestimonialsBlock,
  faq: siteFaqBlock,
  'cta-band': siteCtaBandBlock,
  'pricing-table': sitePricingTableBlock,
  comparison: siteComparisonBlock,
  team: siteTeamBlock,
  form: siteFormBlock,
  embed: siteEmbedBlock,
  html: siteHtmlBlock,
  'course-grid': siteCourseGridBlock,
  'course-catalog': siteCourseCatalogBlock,
  'featured-course': siteFeaturedCourseBlock,
  'course-reviews': siteCourseReviewsBlock,
  'instructor-cards': siteInstructorCardsBlock,
  'live-stats': siteLiveStatsBlock,
  posts: sitePostsBlock,
  'course-hero': siteCourseHeroBlock,
  'course-curriculum': siteCourseCurriculumBlock,
  'course-pricing': siteCoursePricingBlock,
  'course-instructor': siteCourseInstructorBlock,
  'course-reviews-section': siteCourseReviewsSectionBlock,
  'course-chips': siteCourseChipsBlock,
  'course-info': siteCourseInfoBlock,
  'course-glance': siteCourseGlanceBlock
} as const;

export type TSiteBlockType = keyof typeof SITE_BLOCK_DEFINITIONS;

export type TSiteBlockPropsByType = {
  [K in TSiteBlockType]: z.infer<(typeof SITE_BLOCK_DEFINITIONS)[K]['propsSchema']>;
};

export const SITE_BLOCK_TYPES = Object.keys(SITE_BLOCK_DEFINITIONS) as [TSiteBlockType, ...TSiteBlockType[]];

type SiteBlockNodeSchema = (typeof SITE_BLOCK_DEFINITIONS)[TSiteBlockType]['nodeSchema'];

export const ZSiteBlock = z.discriminatedUnion(
  'type',
  SITE_BLOCK_TYPES.map((type) => SITE_BLOCK_DEFINITIONS[type].nodeSchema) as [
    SiteBlockNodeSchema,
    ...SiteBlockNodeSchema[]
  ]
);
export type TSiteBlock = z.infer<typeof ZSiteBlock>;

export function isSiteBlockType(value: string): value is TSiteBlockType {
  return Object.prototype.hasOwnProperty.call(SITE_BLOCK_DEFINITIONS, value);
}

export function getSiteBlockDefinition<T extends TSiteBlockType>(type: T): (typeof SITE_BLOCK_DEFINITIONS)[T] {
  return SITE_BLOCK_DEFINITIONS[type];
}

/**
 * Validates `props` against the schema registered for `type`.
 * @returns the parsed props, or null when they are invalid.
 */
export function parseSiteBlockProps<T extends TSiteBlockType>(
  type: T,
  props: unknown
): TSiteBlockPropsByType[T] | null {
  const result = SITE_BLOCK_DEFINITIONS[type].propsSchema.safeParse(props);

  return result.success ? (result.data as TSiteBlockPropsByType[T]) : null;
}

/**
 * Projects stored block props for an anonymous visitor, dropping author-only fields such as form notification emails.
 */
export function toPublicSiteBlockProps(type: TSiteBlockType, props: Record<string, unknown>): Record<string, unknown> {
  const toPublicProps = SITE_BLOCK_DEFINITIONS[type].toPublicProps as (value: unknown) => Record<string, unknown>;

  return toPublicProps(props);
}
