import type { Component } from 'svelte';
import type { HlsCookieGrant } from '../media-player/types';
import type {
  LearningPathCertificateInfo,
  LearningPathFaqItem,
  LearningPathInstructorItem,
  LearningPathPricingInfo,
  LearningPathReviewItem,
  LearningPathSeriesCourse
} from './learning-path-detail.types';

export type {
  LearningPathCertificateInfo,
  LearningPathFaqItem,
  LearningPathInstructorItem,
  LearningPathPricingInfo,
  LearningPathReviewItem,
  LearningPathSeriesCourse
};

export type NavItem = { label: string; href: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = Component<any>;

export type LandingPageThemeBundle = {
  nav: AnyComponent;
  hero: AnyComponent;
  courseCard: AnyComponent;
  org: AnyComponent;
  course: AnyComponent;
  learningPath: AnyComponent;
  coursesGridClass: string;
};

export type OrgLandingPageTheme =
  | 'minimal'
  | 'bold'
  | 'classic'
  | 'saas'
  | 'tech'
  | 'studio'
  | 'corporate'
  | 'terminal'
  | 'editorial'
  | 'vibrant'
  | 'quartz';

export type OrgLandingPageFeaturedCourse = {
  enabled?: boolean;
};

export type CourseItem = {
  id: string;
  slug?: string;
  bannerImage?: string | null;
  title: string;
  description: string;
  type?: string;
  typeLabel?: string;
  isPublished?: boolean;
  cost?: number;
  currency?: string;
  lessonCount?: number;
  exerciseCount?: number;
  activityCount?: number;
  format?: string | null;
  moduleCount?: number | null;
  totalStudents?: number;
  metadata?: {
    discount?: number;
    showDiscount?: boolean;
  };
  tags?: Array<{
    id: string;
    name: string;
    slug: string;
    color?: string | null;
  }>;
  // Fallbacks for specific templates that might still want to use these
  image?: string;
  link?: string;
  price?: string;
  duration?: string;
  level?: string;
};

export type LearningPathItem = {
  id: string;
  slug?: string;
  logo?: string | null;
  /** Alt text for `logo`; empty or missing marks the cover as decorative. */
  coverImageAlt?: string | null;
  title: string;
  description: string;
  isPublished?: boolean;
  cost?: number;
  currency?: string;
  courseCount?: number;
  /** Time to complete in minutes; null hides it. */
  durationMinutes?: number | null;
  previewCourses?: Array<{ title: string; coverImage?: string | null }>;
  totalStudents?: number;
  hasCertificate?: boolean;
  metadata?: {
    discount?: number;
    showDiscount?: boolean;
  };
  // Fallbacks for specific templates that might still want to use these
  image?: string;
  link?: string;
  price?: string;
};

export type FooterSocialPlatform =
  | 'instagram'
  | 'x'
  | 'linkedin'
  | 'facebook'
  | 'youtube'
  | 'github'
  | 'tiktok'
  | 'website';

export type FooterSocial = { platform: FooterSocialPlatform; href: string };

export type FooterColumnLink = { id: string; label: string; href: string };

export type FooterColumn = {
  id: string;
  heading: string;
  links: FooterColumnLink[];
  cta?: { label: string; href: string };
};

export type OrgLandingPageFooterConfig = {
  brand: {
    tagline?: string;
    copyright?: string;
    socials: FooterSocial[];
  };
  columns: FooterColumn[];
  bottom?: {
    text?: string;
    links: FooterColumnLink[];
  };
};
export type LandingPageEmbed = {
  enabled?: boolean;
  title: string;
  description?: string;
  code: string;
  secondaryAction?: {
    label: string;
    href: string;
  };
};

export type LandingPageCallout = {
  enabled?: boolean;
  heading: string;
  description: string;
  action: {
    label: string;
    href: string;
  };
};

export type LandingPageLinkIcon =
  | 'help-circle'
  | 'life-buoy'
  | 'book-open'
  | 'video'
  | 'users'
  | 'message-circle'
  | 'newspaper'
  | 'rocket'
  | 'calendar'
  | 'mail';

export type LandingPageLinkCard = {
  icon: LandingPageLinkIcon;
  title: string;
  description: string;
  href: string;
};

export type LandingPageLinks = {
  enabled?: boolean;
  heading: string;
  description?: string;
  /** Bold template card footer chip (e.g. Visit). */
  boldVisitLabel?: string;
  /** Classic template card footer (e.g. Learn more). */
  classicLearnMoreLabel?: string;
  cards: LandingPageLinkCard[];
};

/**
 * Localizable UI chrome strings used across landing templates.
 * Every field is optional; when absent, each template falls back to its own
 * English default that fits the template's voice. Consumers (e.g. dashboard
 * with translations) pass an object of resolved strings to override defaults
 * in one place rather than per template.
 */
export interface OrgLandingPageLabels {
  /** Eyebrow above the catalog section. Default per template (often "Catalog"). */
  catalogEyebrow?: string;
  /** Section heading for the catalog. Default per template (e.g. "Our Courses", "Courses starting this season."). */
  catalogHeading?: string;
  /** Optional description under the catalog heading. Default per template, only used where the template renders one. */
  catalogDescription?: string;
  /** Label for the catalog "browse all"/"view more" CTA. Default per template (e.g. "Browse all →", "View more courses"). */
  browseCoursesLabel?: string;
  /** Per-card CTA on a course card. Default: "Enroll" (Bold defaults to "Details"). */
  enrollLabel?: string;
  /** Displayed in place of the price when cost is 0. Default: "Free". An empty string hides the price of free items. */
  freeLabel?: string;
  /** Tag/badge prefix for a featured course (editorial hero, vibrant featured panel). Default: "Featured". */
  featuredLabel?: string;
  /** Filter chip label for "show all" in templates that render a filter bar. Default: "All". */
  filterAllLabel?: string;
  /** CTA for the featured-course block (vibrant). Default: "Start this course". */
  startCourseLabel?: string;
  /** Plural-aware lesson-count label. Default: `${count} lessons` / `1 lesson`. */
  lessonsLabel?: (count: number) => string;
  /** Plural-aware exercise-count label. Default: `${count} exercises` / `1 exercise`. */
  exercisesLabel?: (count: number) => string;
  /** Plural-aware activity-count label. Default: `${count} activities` / `1 activity`. */
  activitiesLabel?: (count: number) => string;
  /** Summary for a single-activity course before its module count is known. Default: "Course". */
  singleActivityCourseLabel?: string;
  /** Plural-aware module count for single-activity courses. Default: `${count} modules` / `1 module`. */
  singleActivityModulesLabel?: (count: number) => string;
  /** Plural-aware enrolled-students label. Default: `${count} enrolled`. */
  enrolledLabel?: (count: number) => string;
  /** Eyebrow for the Resources/Links section. Default per template (typically "Resources"). */
  resourcesEyebrow?: string;
  /** Eyebrow for the Embed section in templates that render one (terminal). Default: "Embed". */
  embedEyebrow?: string;
  /** Eyebrow for the Callout section. Default per template (e.g. "Ready when you are", "Get started"). */
  calloutEyebrow?: string;
  /** Card footer CTA on the resources/links section. Default per template ("Learn more", "Visit"). Separate from the existing per-template `boldVisitLabel` / `classicLearnMoreLabel` on `LandingPageLinks`, which still apply to those specific templates. */
  learnMoreLabel?: string;
  /** Empty catalog title when no courses are published. Default: "No courses published yet". */
  catalogEmptyTitle?: string;
  /** Empty catalog description when no courses are published. Default: "Check back soon for new programs." */
  catalogEmptyDescription?: string;
  /** Section heading for the Learning Paths catalog on the home page. Default: "Learning Paths". */
  learningPathsHeading?: string;
  /** Label for the Learning Paths "browse all"/"view more" CTA. Default: "View more learning paths". */
  browseLearningPathsLabel?: string;
  /** "Learning Path" identity chip shown on every learning path card. Default: "Learning Path". */
  learningPathLabel?: string;
  /** Plural-aware course-count label for a learning path card. Default: `${count} courses` / `1 course`. */
  learningPathCourseCountLabel?: (count: number) => string;
  /** Empty catalog title when no learning paths are published. Default: "No learning paths published yet". */
  learningPathsEmptyTitle?: string;
  /** Empty catalog description when no learning paths are published. Default: "Check back soon for new programs." */
  learningPathsEmptyDescription?: string;
  /** Certificate label for a learning path card. Default: "Certificate". */
  learningPathCertificateLabel?: string;
  learningPathMoreCoursesLabel?: string;
  /** Time to complete on a learning path card. Default: `2 h 30 min`. */
  learningPathDurationLabel?: (minutes: number) => string;
  courseOutlineHeading?: string;
  courseOutlineDescription?: string;
  courseCountLabel?: (count: number) => string;
  learnersLabel?: (count: number) => string;
  tracksLabel?: (count: number) => string;
  terminalEnrollLabel?: string;
}

export type CourseCurriculumItemKind = 'lesson' | 'exercise' | 'activity';

export type CourseCurriculumLesson = {
  id: string;
  title: string;
  durationMinutes?: number;
  kind?: CourseCurriculumItemKind;
  modules?: Array<{ id: string; title: string }>;
};

export type CourseCurriculumActivity = {
  id: string;
  title: string;
  activityKind?: string;
  modules?: Array<{ id: string; title: string }>;
};

export type CourseCurriculumSection = {
  id: string;
  title: string;
  lessons: CourseCurriculumLesson[];
  exerciseCount?: number;
  /** Rows to list, lessons, exercises and activities in course order. Falls back to `lessons`. */
  items?: CourseCurriculumLesson[];
  activities?: CourseCurriculumActivity[];
  activityCount?: number;
  /** Marks content outside any section, shown as its own module with no rows. */
  standalone?: CourseCurriculumItemKind;
};

export type CourseReviewItem = {
  id: string;
  name: string;
  avatarUrl?: string;
  rating: number;
  description: string;
  createdAt?: string;
};

export type CourseInstructor = {
  name: string;
  role?: string;
  imgUrl?: string;
  description?: string;
  coursesNo?: number;
};

export type LandingPrimaryAction = {
  label: string;
  href?: string;
  disabled?: boolean;
  onclick?: (event: MouseEvent) => void;
};

/** Fallback kicker for the Tech template when `hero.eyebrow` is unset. */
export const DEFAULT_TECH_HERO_EYEBROW = '// engineering academy';

/** A hero video, already resolved to something the visitor's browser can play. */
export type LandingHeroVideo = {
  type: 'youtube' | 'vimeo' | 'generic' | 'upload' | 'google_drive';
  url: string;
  /** `url` is an HLS master playlist. */
  hls?: boolean;
  thumbnailUrl?: string | null;
  title?: string | null;
  /** Accessible name of the play button. Default: "Play video". */
  playLabel?: string;
  /** Prepares HLS playback (for example by minting a playback cookie) before the player loads. */
  onBeforeHlsLoad?: () => Promise<HlsCookieGrant | void>;
  /** Fetches a fresh playback link when the visitor presses play, for links that expire. Falls back to `url`. */
  resolveUrl?: () => Promise<string | null>;
};

export type LandingPageHero = {
  heading: string;
  subheading: string;
  primaryAction: LandingPrimaryAction;
  secondaryAction?: { label: string; href: string };
  image?: string;
  /** Shown in place of `image` when set. */
  video?: LandingHeroVideo;
  stats?: Array<{ label: string; value: string }>;
  /** Small kicker above the heading. Used by templates that render one (e.g. Tech). */
  eyebrow?: string;
};

export type CoursePricing = {
  cost: number;
  currency: string;
  discount?: number;
  showDiscount?: boolean;
  ctaLabel: string;
  ctaHref?: string;
  ctaOnclick?: (event: MouseEvent) => void;
  ctaDisabled?: boolean;
  features?: string[];
  reward?: {
    show: boolean;
    description: string;
  };
};

export type CourseSocialProof = {
  rating?: number;
  lessons?: number;
  type?: string;
  hasCertificate?: boolean;
};

export type CourseInfoBlocks = {
  requirements?: string;
  description?: string;
  goals?: string;
  certificateUrl?: string;
};

export type CourseChipSections = {
  skills?: string[];
  tools?: string[];
};

export type CourseCurriculum = {
  grouped: boolean;
  sections: CourseCurriculumSection[];
};

export interface CourseLandingPageLabels {
  socialProofRatingLabel?: string;
  socialProofLessonsLabel?: string;
  socialProofTypeLabel?: string;
  socialProofCertificateLabel?: string;
  curriculumEyebrow?: string;
  curriculumHeading?: string;
  lessonsLabel?: (count: number) => string;
  exercisesLabel?: (count: number) => string;
  /** Type label on a module that is a single lesson outside any section. Default: "Lesson". */
  standaloneLessonLabel?: string;
  /** Type label on a module that is a single exercise outside any section. Default: "Exercise". */
  standaloneExerciseLabel?: string;
  activitiesLabel?: (count: number) => string;
  /** Plural-aware module count for a course whose only content is one activity. Default: `${count} modules` / `1 module`. */
  singleActivityModulesLabel?: (count: number) => string;
  /** Label for a single-activity course when its module count is unknown. Default: "Course". */
  singleActivityCourseLabel?: string;
  lecturePrefix?: (index: number) => string;
  infoRequirementsHeading?: string;
  infoRequirementsEyebrow?: string;
  infoDescriptionHeading?: string;
  infoDescriptionEyebrow?: string;
  infoGoalsHeading?: string;
  infoGoalsEyebrow?: string;
  infoCertificateHeading?: string;
  infoCertificateEyebrow?: string;
  instructorEyebrow?: string;
  instructorHeading?: string;
  instructorCoursesLabel?: (count: number) => string;
  reviewsEyebrow?: string;
  reviewsHeading?: string;
  reviewsAverageLabel?: (count: number) => string;
  pricingEyebrow?: string;
  /** Shown as the amount for a free course. An empty string leaves the amount out of the enrol box. */
  freeLabel?: string;
  pricingRewardLabel?: string;
  chipsSkillsEyebrow?: string;
  chipsSkillsHeading?: string;
  chipsToolsEyebrow?: string;
  chipsToolsHeading?: string;
  chipsShowAllLabel?: string;
  chipsShowLessLabel?: string;
  navAboutLabel?: string;
  navCurriculumLabel?: string;
  navSkillsLabel?: string;
  navInstructorLabel?: string;
  navReviewsLabel?: string;
  navPricingLabel?: string;
  /** Curriculum heading combining both counts. Default: `${lessons} across ${modules} modules`. */
  curriculumSummaryLabel?: (lessonCount: number, moduleCount: number) => string;
  /** Lesson duration shown on a curriculum row. Default: `${minutes} min`. */
  lessonDurationLabel?: (minutes: number) => string;
  /** Row label for the exercise count in a facts table. Default: "Exercises". */
  factExercisesLabel?: string;
  /** Row label for the activity count in a facts table. Default: "Activities". */
  factActivitiesLabel?: string;
  /** Row label for the module count in a facts table. Default: "Modules". */
  factModulesLabel?: string;
  /** Value shown when a course includes a certificate. Default: "Included". */
  factIncludedLabel?: string;
}

export interface LandingLearnerAccount {
  fullname: string;
  email: string;
  avatarUrl?: string;
  /** Learner-scoped destinations; empty when the viewer is not a member of this academy. */
  items: { key: 'myCourses' | 'myCertificates' | 'accountSettings'; label: string; href: string }[];
  /** Optional enrollment note shown above the CTA when not a member (from prototype). */
  note?: string;
  logoutLabel: string;
  logoutHref: string;
  themeLabel: string;
  /** Localized labels for the light/dark/system theme options. */
  themeModeLabels?: { light: string; dark: string; system: string };
  triggerLabel: string;
  /** True while the account payload is still loading — render a skeleton trigger. */
  loading?: boolean;
  /** True in the settings preview — render the trigger but do not open the popover. */
  inert?: boolean;
  /** Callback fired when user selects a theme mode in the segmented control. */
  onThemeChange?: (mode: 'light' | 'dark' | 'system') => void;
}

export type LandingNavAuthAction = {
  label: string;
  href: string;
  loading?: boolean;
  disabled?: boolean;
};

export interface CourseLandingPageProps {
  theme: OrgLandingPageTheme;
  orgName: string;
  logoUrl?: string;
  navItems: NavItem[];
  authAction?: LandingNavAuthAction;
  learnerAccount?: LandingLearnerAccount;
  hero: LandingPageHero;
  socialProof: CourseSocialProof;
  info: CourseInfoBlocks;
  curriculum: CourseCurriculum;
  chips?: CourseChipSections;
  instructor: CourseInstructor;
  reviews: {
    items: CourseReviewItem[];
    averageRating?: number;
  };
  pricing: CoursePricing;
  footer: OrgLandingPageFooterConfig;
  labels?: CourseLandingPageLabels;
}

export type LearningPathHero = {
  chip?: string;
  heading: string;
  subheading: string;
  primaryAction: LandingPrimaryAction;
  cost?: number;
  currency?: string;
  originalCost?: number;
  courseCount?: number;
  totalLessons?: number;
  totalExercises?: number;
  totalStudents?: number;
  rating?: number;
  reviewsCount?: number;
  hasCertificate?: boolean;
  features?: string[];
  instructors?: LearningPathInstructorItem[];
  video?: LandingHeroVideo;
  /** Time to complete in minutes; null hides it. */
  durationMinutes?: number | null;
};

export interface LearningPathLandingPageLabels {
  aboutEyebrow?: string;
  aboutHeading?: string;
  aboutLead?: string;
  skillsHeading?: string;
  seriesEyebrow?: string;
  seriesHeading?: string;
  seriesLead?: string;
  certificateEyebrow?: string;
  certificateHeading?: string;
  certificateIssuerHeading?: string;
  certificateValidityHeading?: string;
  instructorsEyebrow?: string;
  instructorsHeading?: string;
  instructorsLead?: string;
  reviewsEyebrow?: string;
  reviewsHeading?: string;
  reviewsLead?: string;
  faqEyebrow?: string;
  faqHeading?: string;
  pricingEyebrow?: string;
  pricingHeading?: string;
  enrollPathLabel?: string;
  lockedLabel?: string;
  unlockedLabel?: string;
  ratingLabel?: (rating: number) => string;
  courseCountLabel?: (count: number) => string;
  enrolledLabel?: (count: number) => string;
  /** Shown as the amount for a free path. An empty string leaves the amount out and the enrol button without a price. */
  enrollFreeLabel?: string;
  enrollLabel?: (cost: number, currency: string) => string;
  viewAllLabel?: string;
  /** Section-nav tab label for the about section. Default: "About". */
  navAboutLabel?: string;
  /** Section-nav tab label for the course series section. Default: "Courses". */
  navSeriesLabel?: string;
  /** Section-nav tab label for the certificate section. Default: "Certificate". */
  navCertificateLabel?: string;
  /** Section-nav tab label for the instructors section. Default: "Instructors". */
  navInstructorsLabel?: string;
  /** Section-nav tab label for the reviews section. Default: "Reviews". */
  navReviewsLabel?: string;
  /** Section-nav tab label for the FAQ section. Default: "FAQ". */
  navFaqLabel?: string;
  /** Section-nav tab label for the pricing section. Default: "Pricing". */
  navPricingLabel?: string;
  /** "Taught by {first} and {second}". Default: "Taught by {first} and {second}". */
  taughtByTwoLabel?: (first: string, second: string) => string;
  /** "Taught by {names} + {count} more". Default matches the English pattern. */
  taughtByManyLabel?: (names: string, count: number) => string;
  /** Default feature line. Default: "All {courseCount} courses, unlocked in order". */
  featuresCoursesLine?: (courseCount: number) => string;
  /** Default feature line. Default: "{lessons} lessons · {exercises} exercises · 1 capstone". */
  featuresContentLine?: (lessons: number, exercises: number) => string;
  /** Default feature line. Default: "Path certificate on completion". */
  featuresCertificateLine?: string;
  /** Default feature line. Default: "Verified path milestone completion". */
  featuresMilestoneLine?: string;
  /** Default feature line. Default: "Lifetime access, learn at your pace". */
  featuresAccessLine?: string;
  /** Savings badge. Default: "Save {amount} vs individual courses". */
  saveVsIndividualLabel?: (amount: string) => string;
  /** Hero stat caption. Default: "courses in series". */
  statCoursesLabel?: string;
  /** Hero stat caption. Default: "enrolled". */
  statEnrolledLabel?: string;
  /** Hero stat value. Default: "Certificate". */
  statCertificateLabel?: string;
  /** Hero stat caption. Default: "on completion". */
  statOnCompletionLabel?: string;
  /** Caption under the time-to-complete stat. Default: "to complete". */
  statDurationLabel?: string;
  /** Time to complete. Default: `2 h 30 min`. */
  durationLabel?: (minutes: number) => string;
  /** Course authors line. Default: `By ${names}`. */
  seriesAuthorsLabel?: (names: string) => string;
  /** Hero stat caption. Default: "{count} reviews". */
  statReviewsLabel?: (count: number) => string;
  /** Enroll box eyebrow. Default: "Full path". */
  fullPathLabel?: string;
  /** Discount badge. Default: "Save {percent}%". */
  savePercentLabel?: (percent: number) => string;
  /** Social proof line. Default: "{students} already enrolled · {rating} ★ from {reviews} reviews". */
  socialProofLabel?: (students: number, rating: number, reviews: number) => string;
  /** Primary CTA fallback. Default: "Enroll · {cost}". */
  enrollWithCostLabel?: (cost: string) => string;
  /** Series heading with count. Default: "{count} courses in this path". */
  seriesHeadingCount?: (count: number) => string;
  /** Per-course kicker. Default: "Course {index} of {total}". */
  seriesCourseOfLabel?: (index: number, total: number) => string;
  /** Pill on the first course. Default: "Start here". */
  seriesStartHereLabel?: string;
  /** Lock line on later courses of a sequential path. Default: "Unlocks after Course {index}". */
  seriesUnlocksAfterLabel?: (index: number) => string;
  /** Per-course lesson count. Default: "{count} lessons". */
  seriesLessonsCount?: (count: number) => string;
  /** Per-course outcomes heading. Default: "What you'll learn". */
  seriesOutcomesHeading?: string;
  /** Outline toggle. Default: "Show lesson outline". */
  showOutlineLabel?: string;
  /** Outline toggle. Default: "Hide lesson outline". */
  hideOutlineLabel?: string;
  /** Lesson preview badge. Default: "Preview". */
  previewLabel?: string;
}

export interface LearningPathLandingPageProps {
  theme: OrgLandingPageTheme;
  orgName: string;
  logoUrl?: string;
  navItems: NavItem[];
  authAction?: LandingNavAuthAction;
  learnerAccount?: LandingLearnerAccount;
  hero: LearningPathHero;
  about?: {
    outcomes?: string[];
    skills?: string[];
  };
  series: LearningPathSeriesCourse[];
  /** True when each course unlocks after the one before it. */
  sequentialUnlock?: boolean;
  certificate?: LearningPathCertificateInfo | null;
  hasCertificate: boolean;
  instructors: LearningPathInstructorItem[];
  reviews: LearningPathReviewItem[];
  faq: LearningPathFaqItem[];
  pricing?: LearningPathPricingInfo;
  footer: OrgLandingPageFooterConfig;
  labels?: LearningPathLandingPageLabels;
}

export interface OrgLandingPageProps {
  orgName: string;
  logoUrl?: string;
  navItems: NavItem[];
  authAction?: LandingNavAuthAction;
  learnerAccount?: LandingLearnerAccount;
  hero: LandingPageHero;
  courses: CourseItem[];
  hasMoreCourses?: boolean;
  /** When false, templates suppress the empty catalog state while courses are still loading. */
  coursesLoaded?: boolean;
  featuredCourse?: OrgLandingPageFeaturedCourse;
  disableCourseLinks?: boolean;
  learningPaths: LearningPathItem[];
  hasMoreLearningPaths?: boolean;
  embed?: LandingPageEmbed;
  callout?: LandingPageCallout;
  links?: LandingPageLinks;
  footer: OrgLandingPageFooterConfig;
  /** Optional UI-chrome string overrides (eyebrows, CTA labels, plural-aware meta). */
  labels?: OrgLandingPageLabels;
}
