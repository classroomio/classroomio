import type { AccountOrg, PublicOrg } from '$features/app/types';
import type { OrgLandingPageNavItem, OrgLandingPageTheme } from '$lib/utils/types/org';
import type { OrgPublicCourses, OrgPublicLearningPaths } from './types';
import type {
  LandingHeroVideo,
  OrgLandingPageProps,
  LandingPageThemeBundle
} from '@cio/ui/custom/org-landing-page/types';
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

/**
 * Adds the Learning paths link after the saved nav items unless an item already points to /learning-paths.
 */
export function withLearningPathsNavItem(navItems: OrgLandingPageNavItem[]): OrgLandingPageNavItem[] {
  const hasLearningPathsItem = navItems.some((navItem) => navItem.href.startsWith('/learning-paths'));
  if (hasLearningPathsItem) return navItems;

  return [...navItems, { label: t.get('public_learning_paths.heading'), href: '/learning-paths' }];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Reads a string field from an untyped record, returning undefined for other types. */
function readRecordString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

/** Reads a numeric field from an untyped record, returning undefined for other types. */
function readRecordNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' ? value : undefined;
}

/** Reads the path's first courses from an untyped record, dropping malformed entries. */
function readPreviewCourses(value: unknown): Array<{ title: string; coverImage: string | null }> {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).map((course) => ({
    title: readRecordString(course, 'title') ?? '',
    coverImage: readRecordString(course, 'coverImage') ?? null
  }));
}

/**
 * Maps legacy course metadata discount fields to the landing-page shape.
 * Returns undefined when there is no metadata to read.
 */
function mapLandingPageDiscount(
  metadataRecord: Record<string, unknown> | undefined
): { discount?: number; showDiscount?: boolean } | undefined {
  if (!metadataRecord) {
    return undefined;
  }

  return {
    discount: typeof metadataRecord.discount === 'number' ? metadataRecord.discount : undefined,
    showDiscount: typeof metadataRecord.showDiscount === 'boolean' ? metadataRecord.showDiscount : undefined
  };
}

/**
 * Resolves whether a landing-page item is paid: explicit `paymentEnabled` wins,
 * otherwise any positive cost counts as paid.
 */
function resolveLandingPagePaid(
  cost: number | undefined,
  metadataRecord: Record<string, unknown> | undefined
): boolean {
  if (typeof metadataRecord?.paymentEnabled === 'boolean') {
    return metadataRecord.paymentEnabled;
  }

  return typeof cost === 'number' && cost > 0;
}

export function mapPublicCoursesToLandingPageCourses(courses: OrgPublicCourses): OrgLandingPageProps['courses'] {
  return courses.map((course) => {
    const courseRecord = course as Record<string, unknown>;
    const metadataRecord = isRecord(courseRecord.metadata) ? courseRecord.metadata : undefined;
    const tags = Array.isArray(courseRecord.tags)
      ? (courseRecord.tags as OrgLandingPageProps['courses'][number]['tags'])
      : undefined;
    const courseSlug = readRecordString(courseRecord, 'slug') ?? '';
    const courseCost = readRecordNumber(courseRecord, 'cost');
    const courseIsPaid = resolveLandingPagePaid(courseCost, metadataRecord);
    const courseCurrency = readRecordString(courseRecord, 'currency');
    const lessonCount = readRecordNumber(courseRecord, 'lessonCount');
    const exerciseCount = readRecordNumber(courseRecord, 'exerciseCount');
    const activityCount = readRecordNumber(courseRecord, 'activityCount');
    const format = readRecordString(courseRecord, 'format');
    const moduleCount = readRecordNumber(courseRecord, 'moduleCount') ?? readRecordNumber(courseRecord, 'totalModules');
    const totalStudents = readRecordNumber(courseRecord, 'totalStudents');
    const image = readRecordString(courseRecord, 'image');
    const bannerImage = resolveCourseBannerImage({
      bannerImage: readRecordString(courseRecord, 'bannerImage') ?? null,
      logo: readRecordString(courseRecord, 'logo') ?? null
    });
    const price = readRecordString(courseRecord, 'price');
    const duration = readRecordString(courseRecord, 'duration');
    const level = readRecordString(courseRecord, 'level');
    const description = readRecordString(courseRecord, 'description') ?? '';
    const type = readRecordString(courseRecord, 'type');
    const typeLabel =
      type && ['SELF_PACED', 'LIVE_CLASS', 'COMPLIANCE', 'PUBLIC'].includes(type)
        ? t.get(`marketing.popularTypes.types.${type}`)
        : undefined;
    const isPublished = typeof courseRecord.isPublished === 'boolean' ? courseRecord.isPublished : true;

    return {
      id: course.id,
      slug: readRecordString(courseRecord, 'slug'),
      bannerImage,
      title: readRecordString(courseRecord, 'title') ?? '',
      description,
      type,
      typeLabel,
      isPublished,
      cost: courseIsPaid ? courseCost : 0,
      currency: courseCurrency,
      lessonCount,
      exerciseCount,
      activityCount,
      format,
      moduleCount,
      totalStudents,
      metadata: mapLandingPageDiscount(metadataRecord),
      tags,
      image,
      link: courseSlug ? `/course/${courseSlug}` : undefined,
      price: courseIsPaid ? price : undefined,
      duration,
      level
    };
  });
}

/**
 * Maps public learning paths to the landing-page card shape, tolerating
 * untyped API fields and deriving paid state from cost/metadata.
 */
export function mapPublicLearningPathsToLandingPagePaths(
  paths: OrgPublicLearningPaths
): NonNullable<OrgLandingPageProps['learningPaths']> {
  return paths.map((path) => {
    const pathRecord = path as Record<string, unknown>;
    const metadataRecord = isRecord(pathRecord.metadata) ? pathRecord.metadata : undefined;
    const pathSlug = readRecordString(pathRecord, 'slug') ?? '';
    const pathCost = readRecordNumber(pathRecord, 'cost');
    const pathIsPaid = resolveLandingPagePaid(pathCost, metadataRecord);
    const pathCurrency = readRecordString(pathRecord, 'currency');
    const courseCount = readRecordNumber(pathRecord, 'courseCount');
    const coverImage = readRecordString(pathRecord, 'coverImage') ?? readRecordString(pathRecord, 'logo');
    const description = readRecordString(pathRecord, 'description') ?? '';
    const price = readRecordString(pathRecord, 'price');

    return {
      id: path.id,
      slug: readRecordString(pathRecord, 'slug'),
      logo: coverImage ?? null,
      title: readRecordString(pathRecord, 'name') ?? readRecordString(pathRecord, 'title') ?? '',
      description,
      isPublished: typeof pathRecord.isPublished === 'boolean' ? pathRecord.isPublished : true,
      cost: pathIsPaid ? pathCost : 0,
      currency: pathCurrency,
      courseCount,
      previewCourses: readPreviewCourses(pathRecord.previewCourses),
      metadata: mapLandingPageDiscount(metadataRecord),
      image: coverImage,
      link: pathSlug ? `/learning-paths/${pathSlug}` : undefined,
      price: pathIsPaid ? price : undefined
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
    activitiesLabel: (count) => t.get('public_courses.activities', { count }),
    singleActivityCourseLabel: t.get('public_courses.course'),
    singleActivityModulesLabel: (count) => t.get('public_courses.modules', { count }),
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
    learningPathCertificateLabel: t.get('course.navItem.landing_page.certificate'),
    learningPathMoreCoursesLabel: t.get('learningPath.card.more_courses'),
    courseOutlineHeading: t.get('course.navItem.landing_page.course_content'),
    courseOutlineDescription: t.get('public_courses.subtitle'),
    courseCountLabel: (count) => t.get('marketing.popularTypes.course_count', { count }),
    learnersLabel: (count) => t.get('audience.learner_count', { count }),
    tracksLabel: (count) => t.get('common.restricted_page.tracks_label', { count }),
    terminalEnrollLabel: t.get('course.navItem.landing_page.pricing_section.enroll')
  };
}

export interface BuildOrgLandingPagePropsInput {
  courses?: OrgPublicCourses;
  learningPaths?: OrgPublicLearningPaths;
  hasMoreCourses?: boolean;
  hasMoreLearningPaths?: boolean;
  coursesLoaded?: boolean;
  authAction?: OrgLandingPageProps['authAction'];
  learnerAccount?: OrgLandingPageProps['learnerAccount'];
  /** The hero video ready to play: signed by the API for visitors, or a preview for the editor. */
  heroVideo?: LandingHeroVideo;
}

export function buildOrgLandingPageProps(
  org: AccountOrg | PublicOrg,
  landingpage: unknown,
  input: BuildOrgLandingPagePropsInput = {}
): OrgLandingPageProps {
  const {
    courses = [],
    learningPaths = [],
    hasMoreCourses = false,
    hasMoreLearningPaths = false,
    coursesLoaded = true,
    authAction,
    learnerAccount,
    heroVideo
  } = input;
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
    learnerAccount,
    ...normalizedLandingPage,
    navItems: withLearningPathsNavItem(normalizedLandingPage.navItems),
    hero: {
      ...normalizedLandingPage.hero,
      video: heroVideo,
      primaryAction
    },
    courses: mapPublicCoursesToLandingPageCourses(courses),
    hasMoreCourses,
    coursesLoaded,
    learningPaths: mapPublicLearningPathsToLandingPagePaths(learningPaths),
    hasMoreLearningPaths,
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

export async function importLearningPathLandingPageTheme(theme: LandingPageThemeKey) {
  const mod = await importThemeBundle(theme);
  return { default: mod.learningPath };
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
