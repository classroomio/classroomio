import type { AccountOrg, PublicOrg } from '$features/app/types';
import type { OrgLandingPageTheme } from '$lib/utils/types/org';
import type { OrgPublicCourses } from './types';
import type { OrgLandingPageProps, LandingPageThemeBundle } from '@cio/ui/custom/org-landing-page/types';
import { landingPageThemes, normalizeLandingPageSettings } from '@cio/utils/validation/org-landing-page';
import { t } from '$lib/utils/functions/translations';
import { resolveCourseBannerImage } from '@cio/utils/functions';

export {
  createDefaultFooterConfig,
  createDefaultLandingPageSettings,
  defaultLandingPageHero,
  defaultLandingPageSettings,
  isLandingPageTheme,
  landingPageThemes,
  newFooterLinkId,
  normalizeLandingPageSettings,
  resolvePreviewTheme
} from '@cio/utils/validation/org-landing-page';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function mapPublicCoursesToLandingPageCourses(courses: OrgPublicCourses): OrgLandingPageProps['courses'] {
  return courses.map((course) => {
    const courseRecord = course as Record<string, unknown>;
    const metadataRecord = isRecord(courseRecord.metadata) ? courseRecord.metadata : undefined;
    const tags = Array.isArray(courseRecord.tags)
      ? (courseRecord.tags as OrgLandingPageProps['courses'][number]['tags'])
      : undefined;
    const courseSlug = typeof courseRecord.slug === 'string' && courseRecord.slug.length > 0 ? courseRecord.slug : '';
    const courseCost = typeof courseRecord.cost === 'number' ? courseRecord.cost : undefined;
    const courseIsPaid =
      typeof metadataRecord?.paymentEnabled === 'boolean'
        ? metadataRecord.paymentEnabled
        : typeof courseCost === 'number' && courseCost > 0;
    const courseCurrency = typeof courseRecord.currency === 'string' ? courseRecord.currency : undefined;
    const lessonCount = typeof courseRecord.lessonCount === 'number' ? courseRecord.lessonCount : undefined;
    const exerciseCount = typeof courseRecord.exerciseCount === 'number' ? courseRecord.exerciseCount : undefined;
    const totalStudents = typeof courseRecord.totalStudents === 'number' ? courseRecord.totalStudents : undefined;
    const image = typeof courseRecord.image === 'string' ? courseRecord.image : undefined;
    const bannerImage = resolveCourseBannerImage({
      bannerImage: typeof courseRecord.bannerImage === 'string' ? courseRecord.bannerImage : null,
      logo: typeof courseRecord.logo === 'string' ? courseRecord.logo : null
    });
    const price = typeof courseRecord.price === 'string' ? courseRecord.price : undefined;
    const duration = typeof courseRecord.duration === 'string' ? courseRecord.duration : undefined;
    const level = typeof courseRecord.level === 'string' ? courseRecord.level : undefined;
    const description = typeof courseRecord.description === 'string' ? courseRecord.description : '';
    const type = typeof courseRecord.type === 'string' ? courseRecord.type : undefined;
    const typeLabel =
      type && ['SELF_PACED', 'LIVE_CLASS', 'COMPLIANCE', 'PUBLIC'].includes(type)
        ? t.get(`marketing.popularTypes.types.${type}`)
        : undefined;
    const isPublished = typeof courseRecord.isPublished === 'boolean' ? courseRecord.isPublished : true;

    return {
      id: course.id,
      slug: typeof courseRecord.slug === 'string' ? courseRecord.slug : undefined,
      bannerImage,
      title: typeof courseRecord.title === 'string' ? courseRecord.title : '',
      description,
      type,
      typeLabel,
      isPublished,
      cost: courseIsPaid ? courseCost : 0,
      currency: courseCurrency,
      lessonCount,
      exerciseCount,
      totalStudents,
      metadata: metadataRecord
        ? {
            discount: typeof metadataRecord.discount === 'number' ? metadataRecord.discount : undefined,
            showDiscount: typeof metadataRecord.showDiscount === 'boolean' ? metadataRecord.showDiscount : undefined
          }
        : undefined,
      tags,
      image,
      link: courseSlug ? `/course/${courseSlug}` : undefined,
      price: courseIsPaid ? price : undefined,
      duration,
      level
    };
  });
}

export function buildOrgLandingPageLabels(): OrgLandingPageProps['labels'] {
  return {
    catalogEyebrow: t.get('public_courses.heading'),
    catalogHeading: t.get('public_courses.heading'),
    catalogDescription: t.get('public_courses.subtitle'),
    browseCoursesLabel: t.get('dashboard.view_more'),
    enrollLabel: t.get('courses.course_card.learn_more'),
    freeLabel: t.get('course.navItem.landing_page.pricing_section.free'),
    featuredLabel: t.get('public_courses.heading'),
    filterAllLabel: t.get('audience.import.all_courses'),
    startCourseLabel: t.get('course.navItem.landing_page.start_course'),
    lessonsLabel: (count) => t.get('courses.course_card.lessons_count', { count }),
    exercisesLabel: (count) => t.get('courses.course_card.exercises_count', { count }),
    enrolledLabel: (count) => t.get('audience.learner_count', { count }),
    resourcesEyebrow: t.get('settings.landing_page.editor.sections.links'),
    embedEyebrow: t.get('settings.landing_page.editor.sections.embed'),
    calloutEyebrow: t.get('settings.landing_page.editor.sections.callout'),
    learnMoreLabel: t.get('courses.course_card.learn_more'),
    catalogEmptyTitle: t.get('public_courses.catalog_empty.title'),
    catalogEmptyDescription: t.get('public_courses.catalog_empty.description'),
    learningPathsHeading: t.get('common.restricted_page.learning_paths_heading'),
    browseLearningPathsLabel: t.get('dashboard.view_more'),
    learningPathLabel: t.get('common.restricted_page.learning_path_label'),
    learningPathCourseCountLabel: (count) => t.get('marketing.popularTypes.course_count', { count }),
    learningPathsEmptyTitle: t.get('public_courses.catalog_empty.title'),
    learningPathsEmptyDescription: t.get('public_courses.catalog_empty.description'),
    learningPathHoursLabel: (hours) => `${hours}h`,
    learningPathCertificateLabel: t.get('course.navItem.landing_page.certificate'),
    courseOutlineHeading: t.get('course.navItem.landing_page.course_content'),
    courseOutlineDescription: t.get('public_courses.subtitle'),
    courseCountLabel: (count) => t.get('marketing.popularTypes.course_count', { count }),
    learnersLabel: (count) => t.get('audience.learner_count', { count }),
    tracksLabel: (count) => t.get('common.restricted_page.tracks_label', { count }),
    terminalEnrollLabel: t.get('course.navItem.landing_page.pricing_section.enroll')
  };
}

export function buildOrgLandingPageProps(
  org: AccountOrg | PublicOrg,
  landingpage: unknown,
  courses: OrgPublicCourses,
  hasMoreCourses = false,
  authAction?: OrgLandingPageProps['authAction'],
  options?: { coursesLoaded?: boolean; learnerAccount?: OrgLandingPageProps['learnerAccount'] }
): OrgLandingPageProps {
  const normalizedLandingPage = normalizeLandingPageSettings(landingpage);
  const configuredPrimaryAction = normalizedLandingPage.hero.primaryAction;
  const primaryAction =
    configuredPrimaryAction.href === '/login' && authAction && !authAction.loading
      ? { ...configuredPrimaryAction, href: authAction.href }
      : configuredPrimaryAction;

  return {
    orgName: org.name,
    logoUrl: org.avatarUrl || undefined,
    authAction,
    learnerAccount: options?.learnerAccount,
    ...normalizedLandingPage,
    hero: {
      ...normalizedLandingPage.hero,
      primaryAction
    },
    courses: mapPublicCoursesToLandingPageCourses(courses),
    hasMoreCourses,
    coursesLoaded: options?.coursesLoaded ?? true,
    labels: buildOrgLandingPageLabels()
  };
}

export type LandingPageThemeKey = (typeof landingPageThemes)[number];

export const DEFAULT_LANDING_PAGE_THEME: LandingPageThemeKey = 'quartz';

const THEME_BUNDLE_LOADERS: Record<LandingPageThemeKey, () => Promise<LandingPageThemeBundle>> = {
  minimal: () => import('@cio/ui/custom/org-landing-page/minimal'),
  bold: () => import('@cio/ui/custom/org-landing-page/bold'),
  classic: () => import('@cio/ui/custom/org-landing-page/classic'),
  saas: () => import('@cio/ui/custom/org-landing-page/saas'),
  tech: () => import('@cio/ui/custom/org-landing-page/tech'),
  studio: () => import('@cio/ui/custom/org-landing-page/studio'),
  corporate: () => import('@cio/ui/custom/org-landing-page/corporate'),
  terminal: () => import('@cio/ui/custom/org-landing-page/terminal'),
  editorial: () => import('@cio/ui/custom/org-landing-page/editorial'),
  vibrant: () => import('@cio/ui/custom/org-landing-page/vibrant'),
  quartz: () => import('@cio/ui/custom/org-landing-page/quartz')
};

export function importThemeBundle(theme: LandingPageThemeKey): Promise<LandingPageThemeBundle> {
  const load = THEME_BUNDLE_LOADERS[theme] ?? THEME_BUNDLE_LOADERS[DEFAULT_LANDING_PAGE_THEME];
  return load();
}

export async function importThemeComponent(theme: LandingPageThemeKey) {
  const mod = await importThemeBundle(theme);
  return { default: mod.org };
}

export async function importCourseLandingPageTheme(theme: LandingPageThemeKey) {
  const mod = await importThemeBundle(theme);
  return { default: mod.course };
}

const NAV_SNIPPET_THEMES: ReadonlySet<LandingPageThemeKey> = new Set([
  'minimal',
  'saas',
  'tech',
  'studio',
  'corporate',
  'terminal',
  'editorial',
  'vibrant'
]);

/**
 * Checks whether a landing page theme renders its navigation inside the hero component.
 *
 * @param theme - The landing page theme key.
 * @returns `true` if navigation is rendered inside the hero section.
 */
export function themeRendersNavInsideHero(theme: LandingPageThemeKey): boolean {
  return NAV_SNIPPET_THEMES.has(theme);
}

/**
 * Resolves the CSS class string for the landing page header shell container.
 *
 * @param _theme - The landing page theme key.
 * @returns Tailwind CSS utility class string for header background, foreground, and font.
 */
export function themeHeaderShellClass(_theme: LandingPageThemeKey): string {
  return 'bg-[var(--landing-bg)] text-[var(--landing-fg)] font-sans';
}

export { themeStyle } from '@cio/ui/custom/org-landing-page/theme-style';

/**
 * Dynamically imports the course card component for a given landing page theme.
 *
 * @param theme - The landing page theme key.
 * @returns A promise resolving to the theme's course card component.
 */
export async function importThemeCourseCard(theme: LandingPageThemeKey) {
  return (await importThemeBundle(theme)).courseCard;
}

/**
 * Dynamically imports the navigation and hero components for a given landing page theme.
 *
 * @param theme - The landing page theme key.
 * @returns A promise resolving to an object containing NavComponent and HeroComponent.
 */
export async function importThemeNavHero(theme: LandingPageThemeKey) {
  const mod = await importThemeBundle(theme);
  return { NavComponent: mod.nav, HeroComponent: mod.hero };
}
