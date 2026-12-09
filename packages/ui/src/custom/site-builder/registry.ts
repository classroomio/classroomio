import type { Component } from 'svelte';
import { SITE_BLOCK_DEFINITIONS, type TSiteBlockType } from '@cio/utils/validation/site';

import { THEME_COMPONENTS } from './adapters/theme-components';
import { SITE_BLOCK_INSPECTORS, type SiteFieldDescriptor } from './inspector';
import type { OrgLandingPageTheme } from '../org-landing-page/types';
import type { SiteBlockProps } from './types';
import HeadingBlock from './blocks/heading.svelte';
import RichTextBlock from './blocks/rich-text.svelte';
import ButtonGroupBlock from './blocks/button-group.svelte';
import ImageBlock from './blocks/image.svelte';
import VideoBlock from './blocks/video.svelte';
import IconListBlock from './blocks/icon-list.svelte';
import EyebrowBlock from './blocks/eyebrow.svelte';
import HeroBlock from './blocks/hero.svelte';
import AnnouncementBlock from './blocks/announcement.svelte';
import LogoStripBlock from './blocks/logo-strip.svelte';
import StatsBlock from './blocks/stats.svelte';
import FeatureGridBlock from './blocks/feature-grid.svelte';
import BentoBlock from './blocks/bento.svelte';
import StepsBlock from './blocks/steps.svelte';
import TestimonialsBlock from './blocks/testimonials.svelte';
import FaqBlock from './blocks/faq.svelte';
import CtaBandBlock from './blocks/cta-band.svelte';
import PricingTableBlock from './blocks/pricing-table.svelte';
import ComparisonBlock from './blocks/comparison.svelte';
import TeamBlock from './blocks/team.svelte';
import FormBlock from './blocks/form.svelte';
import EmbedBlock from './blocks/embed.svelte';
import HtmlBlock from './blocks/html.svelte';
import CourseGridBlock from './blocks/course-grid.svelte';
import CourseCatalogBlock from './blocks/course-catalog.svelte';
import FeaturedCourseBlock from './blocks/featured-course.svelte';
import CourseReviewsBlock from './blocks/course-reviews.svelte';
import InstructorCardsBlock from './blocks/instructor-cards.svelte';
import LiveStatsBlock from './blocks/live-stats.svelte';
import PostsBlock from './blocks/posts.svelte';
import CourseHeroBlock from './blocks/course-hero.svelte';
import CourseCurriculumBlock from './blocks/course-curriculum.svelte';
import CoursePricingBlock from './blocks/course-pricing.svelte';
import CourseInstructorBlock from './blocks/course-instructor.svelte';
import CourseReviewsSectionBlock from './blocks/course-reviews-section.svelte';
import CourseChipsBlock from './blocks/course-chips.svelte';
import CourseInfoBlock from './blocks/course-info.svelte';
import CourseGlanceBlock from './blocks/course-glance.svelte';

type ThemeVariantMap = Record<OrgLandingPageTheme, Component<any>>;

export interface SiteBlockEntry<TType extends TSiteBlockType> {
  type: TType;
  component: Component<SiteBlockProps<TType>>;
  category: (typeof SITE_BLOCK_DEFINITIONS)[TType]['category'];
  plan: (typeof SITE_BLOCK_DEFINITIONS)[TType]['plan'];
  /** Translation key for the block's name in the library. */
  label: string;
  icon: string;
  /** Layouts an author can pick. A node without a variant renders the theme variant when the block has one. */
  variants: readonly string[];
  /** The theme's existing component used as this block's default variant, for the blocks that have one. */
  themeVariants?: ThemeVariantMap;
  inspector: SiteFieldDescriptor[];
}

function entry<TType extends TSiteBlockType>(
  type: TType,
  component: unknown,
  icon: string,
  themeVariants?: ThemeVariantMap
): SiteBlockEntry<TType> {
  const definition = SITE_BLOCK_DEFINITIONS[type];

  return {
    type,
    component: component as Component<SiteBlockProps<TType>>,
    category: definition.category,
    plan: definition.plan,
    label: 'site.block.' + type + '.name',
    icon,
    variants: definition.variants,
    themeVariants,
    inspector: SITE_BLOCK_INSPECTORS[type]
  };
}

const themes = Object.keys(THEME_COMPONENTS) as OrgLandingPageTheme[];
const heroVariants = Object.fromEntries(
  themes.map((theme) => [theme, THEME_COMPONENTS[theme].hero])
) as ThemeVariantMap;
const courseCardVariants = Object.fromEntries(
  themes.map((theme) => [theme, THEME_COMPONENTS[theme].courseCard])
) as ThemeVariantMap;

/**
 * The header's per-theme default variants, for apps that render the header without a block.
 */
export const SITE_HEADER_THEME_VARIANTS = Object.fromEntries(
  themes.map((theme) => [theme, THEME_COMPONENTS[theme].nav])
) as ThemeVariantMap;

/**
 * Every block type mapped to its component, inspector fields and, where the block has one, the theme variants.
 */
export const SITE_BLOCK_COMPONENTS: { [TType in TSiteBlockType]: SiteBlockEntry<TType> } = {
  heading: entry('heading', HeadingBlock, 'file-text'),
  'rich-text': entry('rich-text', RichTextBlock, 'file-text'),
  'button-group': entry('button-group', ButtonGroupBlock, 'arrow-right'),
  image: entry('image', ImageBlock, 'sparkles'),
  video: entry('video', VideoBlock, 'play'),
  'icon-list': entry('icon-list', IconListBlock, 'check'),
  eyebrow: entry('eyebrow', EyebrowBlock, 'quote'),
  hero: entry('hero', HeroBlock, 'rocket', heroVariants),
  announcement: entry('announcement', AnnouncementBlock, 'zap'),
  'logo-strip': entry('logo-strip', LogoStripBlock, 'building-2'),
  stats: entry('stats', StatsBlock, 'chart-column'),
  'feature-grid': entry('feature-grid', FeatureGridBlock, 'layers'),
  bento: entry('bento', BentoBlock, 'layers'),
  steps: entry('steps', StepsBlock, 'target'),
  testimonials: entry('testimonials', TestimonialsBlock, 'quote'),
  faq: entry('faq', FaqBlock, 'message-circle'),
  'cta-band': entry('cta-band', CtaBandBlock, 'arrow-right'),
  'pricing-table': entry('pricing-table', PricingTableBlock, 'pound-sterling'),
  comparison: entry('comparison', ComparisonBlock, 'layers'),
  team: entry('team', TeamBlock, 'users'),
  form: entry('form', FormBlock, 'mail'),
  embed: entry('embed', EmbedBlock, 'code'),
  html: entry('html', HtmlBlock, 'code'),
  'course-grid': entry('course-grid', CourseGridBlock, 'book-open', courseCardVariants),
  'course-catalog': entry('course-catalog', CourseCatalogBlock, 'search'),
  'featured-course': entry('featured-course', FeaturedCourseBlock, 'star'),
  'course-reviews': entry('course-reviews', CourseReviewsBlock, 'star'),
  'instructor-cards': entry('instructor-cards', InstructorCardsBlock, 'graduation-cap'),
  'live-stats': entry('live-stats', LiveStatsBlock, 'trending-up'),
  posts: entry('posts', PostsBlock, 'file-text'),
  'course-hero': entry('course-hero', CourseHeroBlock, 'rocket'),
  'course-curriculum': entry('course-curriculum', CourseCurriculumBlock, 'book-open'),
  'course-pricing': entry('course-pricing', CoursePricingBlock, 'pound-sterling'),
  'course-instructor': entry('course-instructor', CourseInstructorBlock, 'graduation-cap'),
  'course-reviews-section': entry('course-reviews-section', CourseReviewsSectionBlock, 'star'),
  'course-chips': entry('course-chips', CourseChipsBlock, 'check'),
  'course-info': entry('course-info', CourseInfoBlock, 'file-text'),
  'course-glance': entry('course-glance', CourseGlanceBlock, 'clock')
};
