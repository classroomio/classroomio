import type { Course, CourseContentItem } from '$features/course/utils/types';
import { NAV_ITEMS, NAV_ITEM_KEY } from './constants';

import { ContentType } from '@cio/utils/constants/content';
import { getCourseOutline } from '@cio/utils/functions/course-content';
import type { Review } from '$features/course/utils/types';
import get from 'lodash/get';
import type { AccountOrg, PublicOrg } from '$features/app/types';
import { normalizeLandingPageSettings, resolveLandingChrome } from '$features/org/utils/landing-page';
import type { KbSiteLandingLink } from '$features/kb/utils/types';
import type { CourseLandingPageProps, LandingHeroVideo, OrgLandingPageTheme } from '@cio/ui/custom/org-landing-page';
import { calcCourseCost, isCourseFree } from '$lib/utils/functions/course';
import { isFreePriceHidden, resolveFreeLabel } from '$features/org/utils/free-price';
import { toFiniteNumber } from '@cio/utils/functions';
import { t } from '$lib/utils/functions/translations';
import { processErrors } from '$lib/utils/functions/validator';
import z from 'zod';

export type LandingPageLesson = {
  id: string;
  title: string | null;
  order?: number | null;
  createdAt?: string | null;
};

export type LandingPageItem = {
  id: string;
  title: string | null;
  kind: 'lesson' | 'exercise' | 'activity';
  modules?: Array<{ id: string; title: string | null }>;
};

export type LandingPageActivity = {
  id: string;
  title: string | null;
  order?: number | null;
  createdAt?: string | null;
  activityKind?: string | null;
  modules?: Array<{ id: string; title: string | null }>;
};

export type LandingPageSection = {
  id: string;
  title: string | null;
  lessons: LandingPageLesson[];
  exerciseCount: number;
  items: LandingPageItem[];
  activities: LandingPageActivity[];
  activityCount: number;
  standalone?: 'lesson' | 'exercise' | 'activity';
};

function sortLessons(lessons: LandingPageLesson[]): LandingPageLesson[] {
  return [...lessons]
    .sort((a, b) => new Date(a.createdAt || '').getTime() - new Date(b.createdAt || '').getTime())
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function getLessonsFromItems(items: CourseContentItem[]): LandingPageLesson[] {
  const lessonItems = items.filter((item) => item.type === ContentType.Lesson);
  const lessons = lessonItems.map((lesson) => ({
    id: lesson.id,
    title: lesson.title,
    order: lesson.order ?? null,
    createdAt: lesson.createdAt ?? null
  }));

  return lessons;
}

function getExerciseCountFromItems(items: CourseContentItem[]): number {
  return items.filter((item) => item.type === ContentType.Exercise).length;
}

function toLandingPageItem(item: CourseContentItem): LandingPageItem {
  const kind =
    item.type === ContentType.Exercise ? 'exercise' : item.type === ContentType.Activity ? 'activity' : 'lesson';

  if (item.type !== ContentType.Activity) return { id: item.id, title: item.title, kind };

  const activity = item as CourseContentItem & {
    modules?: Array<{ identifier: string; title: string | null }> | null;
  };
  const modules = (activity.modules ?? []).map((module, index) => ({
    id: `${item.id}:module:${index}`,
    title: module.title
  }));

  return { id: item.id, title: item.title, kind, modules };
}

function toLandingPageActivity(activity: CourseContentItem): LandingPageActivity {
  const activityModules = (activity as { modules?: Array<{ identifier: string; title: string }> | null }).modules ?? [];
  const modules = activityModules.map((module, index) => ({
    id: `${activity.id}:module:${index}`,
    title: module.title
  }));

  return {
    id: activity.id,
    title: activity.title,
    order: activity.order ?? null,
    createdAt: activity.createdAt ?? null,
    activityKind: (activity as { activityKind?: string | null }).activityKind ?? null,
    modules
  };
}

function getActivitiesFromItems(items: CourseContentItem[]): LandingPageActivity[] {
  const activityItems = items.filter((item) => item.type === ContentType.Activity);
  const activities = activityItems.map(toLandingPageActivity);

  return [...activities]
    .sort((a, b) => new Date(a.createdAt || '').getTime() - new Date(b.createdAt || '').getTime())
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function getCourseLessons(course: Course): LandingPageLesson[] {
  if (!course?.content) return [];

  if (course.content.grouped) {
    const groupedLessons = course.content.sections.flatMap((section) => getLessonsFromItems(section.items));
    return sortLessons(groupedLessons);
  }

  if (!course.content.items.length) return [];
  return getLessonsFromItems(course.content.items);
}

/**
 * Curriculum modules in outline order. Each lesson or exercise outside any section is its own module.
 */
function getOutlineSections(course: Course): LandingPageSection[] {
  return getCourseOutline(course.content).map((entry) => {
    if (entry.kind === 'section') {
      const sectionLessons = getLessonsFromItems(entry.section.items);
      const sectionExerciseCount = getExerciseCountFromItems(entry.section.items);
      const sectionItems = entry.section.items.map(toLandingPageItem);
      const sectionActivities = getActivitiesFromItems(entry.section.items);

      return {
        id: entry.section.id,
        title: entry.section.title ?? course.title ?? 'Lessons',
        lessons: sectionLessons,
        exerciseCount: sectionExerciseCount,
        items: sectionItems,
        activities: sectionActivities,
        activityCount: sectionActivities.length
      };
    }

    const item = toLandingPageItem(entry.item);
    const standaloneLessons = getLessonsFromItems([entry.item]);
    const standaloneExerciseCount = getExerciseCountFromItems([entry.item]);
    const standaloneActivities = getActivitiesFromItems([entry.item]);

    return {
      id: `standalone-${entry.item.id}`,
      title: entry.item.title,
      lessons: standaloneLessons,
      exerciseCount: standaloneExerciseCount,
      items: [],
      activities: standaloneActivities,
      activityCount: standaloneActivities.length,
      standalone: item.kind
    };
  });
}

export function getCourseSections(course: Course): LandingPageSection[] {
  if (!course?.content) return [];

  if (course.content.grouped) {
    return getOutlineSections(course);
  }

  if (!course.content.items.length) return [];

  const lessons = getLessonsFromItems(course.content.items);
  const exerciseCount = getExerciseCountFromItems(course.content.items);
  const items = course.content.items.map(toLandingPageItem);
  const activities = getActivitiesFromItems(course.content.items);

  return [
    {
      id: 'ungrouped',
      title: course.title ?? t.get('course.navItem.landing_page.lessons'),
      lessons,
      exerciseCount,
      items,
      activities,
      activityCount: activities.length
    }
  ];
}

export function getTotalActivities(sections: LandingPageSection[]) {
  return sections.reduce((total, section) => {
    return total + section.activities.length;
  }, 0);
}

export function getTotalLessons(sections: LandingPageSection[]) {
  return sections.reduce((total, section) => {
    return total + section.lessons.length;
  }, 0);
}

export function resolveCourseNavHref(href: string) {
  return href.startsWith('#') ? `/${href}` : href;
}

export function isEmptyReview(review: Review | null | undefined) {
  if (!review) return true;

  const hasName = !!review.name?.trim();
  const hasDescription = !!review.description?.trim();
  const hasAvatar = !!review.avatar_url?.trim();

  return !hasName && !hasDescription && !hasAvatar;
}

export function normalizeReview(review: Review): Review {
  const parsedRating = toFiniteNumber(review.rating) ?? 1;

  return {
    ...review,
    hide: !!review.hide,
    name: typeof review.name === 'string' ? review.name : '',
    avatar_url: typeof review.avatar_url === 'string' ? review.avatar_url : '',
    description: typeof review.description === 'string' ? review.description : '',
    rating: parsedRating
  };
}

export function validateReview(review?: Review | null): Record<string, string> {
  if (!review) return {};

  const reviewSchema = z.object({
    name: z.string().min(5, {
      message: t.get('course.navItem.landing_page.editor.reviews_form.validations.name.min_char')
    }),
    avatar_url: z.string().min(6, {
      message: t.get('course.navItem.landing_page.editor.reviews_form.validations.avatar_url.message')
    }),
    rating: z
      .number()
      .min(1, {
        message: t.get('course.navItem.landing_page.editor.reviews_form.validations.rating.message')
      })
      .max(5, {
        message: t.get('course.navItem.landing_page.editor.reviews_form.validations.rating.message')
      }),
    description: z.string().min(10, {
      message: t.get('course.navItem.landing_page.editor.reviews_form.validations.description.min_char')
    })
  });

  const { error } = reviewSchema.safeParse(review);

  return processErrors(error);
}

export function filterNavItems(course: Course, reviews: Review[]) {
  const rules = get(course, 'metadata.sectionDisplay', {});

  return NAV_ITEMS.filter((item) => {
    const key = item.key;

    if (typeof rules[key] === 'boolean') {
      return !!rules[key];
    }

    if (key === NAV_ITEM_KEY.REVIEWS) {
      // Show only if there are reviews added
      return reviews.length > 0;
    }

    // In case they are undefined
    return true;
  });
}

function toCurriculumModule(module: { id: string; title: string | null }) {
  const title = module.title ?? t.get('common.restricted_page.untitled_lesson');
  return { id: module.id, title };
}

function toCurriculumLesson(lesson: LandingPageLesson) {
  const title = lesson.title ?? t.get('common.restricted_page.untitled_lesson');
  return { id: lesson.id, title };
}

function toCurriculumItem(item: LandingPageItem) {
  const itemTitle = item.title ?? t.get('common.restricted_page.untitled_lesson');
  const modules = item.modules ? item.modules.map(toCurriculumModule) : undefined;
  return { id: item.id, title: itemTitle, kind: item.kind, modules };
}

function toCurriculumActivity(activity: LandingPageActivity) {
  const activityTitle = activity.title ?? t.get('common.restricted_page.untitled_lesson');
  const activityKind = activity.activityKind ?? undefined;
  const modules = (activity.modules ?? []).map(toCurriculumModule);
  return { id: activity.id, title: activityTitle, activityKind, modules };
}

function toCurriculumSection(section: LandingPageSection) {
  const title = section.title ?? t.get('course.navItem.landing_page.lessons');
  const lessons = section.lessons.map(toCurriculumLesson);
  const items = section.items.map(toCurriculumItem);
  const activities = section.activities.map(toCurriculumActivity);

  return {
    id: section.id,
    title,
    lessons,
    exerciseCount: section.exerciseCount,
    items,
    activities,
    activityCount: section.activityCount,
    standalone: section.standalone
  };
}

function toLandingPageReview(r: NonNullable<NonNullable<Course['metadata']>['reviews']>[number], idx: number) {
  return {
    id: `review-${r.id ?? idx}`,
    name: r.name ?? 'Anonymous',
    avatarUrl: r.avatar_url || undefined,
    rating: r.rating ?? 0,
    description: r.description ?? '',
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined
  };
}

export function buildCourseLandingPageProps(
  course: Course,
  org: AccountOrg | PublicOrg,
  options: {
    enrollHref: string;
    enrollDisabled?: boolean;
    authAction?: { label: string; href: string };
    learnerAccount?: CourseLandingPageProps['learnerAccount'];
    onPaidEnrollClick?: (event: MouseEvent) => void;
    heroVideo?: LandingHeroVideo;
    helpSite?: KbSiteLandingLink | null;
  }
): CourseLandingPageProps {
  const landing = normalizeLandingPageSettings(org.landingpage);
  const landingChrome = resolveLandingChrome(landing, options.helpSite);
  const metadata = course.metadata ?? null;
  const reviewsRaw = (metadata?.reviews ?? []) as NonNullable<NonNullable<Course['metadata']>['reviews']>;
  const reviewsVisible = reviewsRaw.filter((r) => !r?.hide);

  const sectionDisplay = (metadata?.sectionDisplay ?? {}) as Record<string, boolean>;
  const isVisible = (key: string, fallback = true) =>
    typeof sectionDisplay[key] === 'boolean' ? sectionDisplay[key] : fallback;

  const sections = getCourseSections(course);
  const totalLessons = getTotalLessons(sections);

  const averageRating =
    reviewsVisible.length > 0
      ? reviewsVisible.reduce((sum, r) => sum + (r.rating || 0), 0) / reviewsVisible.length
      : undefined;

  const hasCertificate = Boolean(metadata?.certificate?.templateUrl || course.certificate?.design?.templateId);

  const courseTypeLabel = course.type
    ? t.get(`marketing.popularTypes.types.${course.type}`)
    : t.get('course.navItem.settings.self_paced');

  const includeRequirement = isVisible(NAV_ITEM_KEY.REQUIREMENT) && Boolean(metadata?.requirements);
  const includeDescription = isVisible(NAV_ITEM_KEY.DESCRIPTION) && Boolean(metadata?.description);
  const includeGoals = isVisible(NAV_ITEM_KEY.GOALS) && Boolean(metadata?.goals);
  const includeCertificate = isVisible(NAV_ITEM_KEY.CERTIFICATE) && Boolean(metadata?.certificate?.templateUrl);
  const includeReviews = isVisible(NAV_ITEM_KEY.REVIEWS, reviewsVisible.length > 0);
  const includeInstructor = isVisible(NAV_ITEM_KEY.INSTRUCTOR);

  const instructor = (metadata?.instructor ?? {}) as NonNullable<Course['metadata']>['instructor'] & {
    name?: string;
    role?: string;
    description?: string;
    imgUrl?: string;
    coursesNo?: number;
  };

  const stats = [
    { label: t.get('course.navItem.landing_page.lessons'), value: totalLessons.toString() },
    averageRating !== undefined
      ? { label: t.get('course.navItem.landing_page.editor.reviews_form.rating'), value: averageRating.toFixed(1) }
      : null,
    hasCertificate
      ? {
          label: t.get('course.navItem.landing_page.certificate'),
          value: t.get('common.restricted_page.included')
        }
      : null
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  const calculatedCost = calcCourseCost(course);
  const isFree = isCourseFree(calculatedCost);
  const pricingCtaLabel = isFree
    ? t.get('course.navItem.landing_page.pricing_section.enroll')
    : t.get('course.navItem.landing_page.pricing_section.buy');
  const pricingEyebrowKey =
    isFree && isFreePriceHidden(org)
      ? 'course.navItem.landing_page.pricing_section.get_started'
      : 'course.navItem.landing_page.pricing_section.enroll';
  const pricingEyebrow = t.get(pricingEyebrowKey);
  const paidEnrollClick = !isFree && !options.enrollDisabled ? options.onPaidEnrollClick : undefined;
  const curriculumSections = sections.map(toCurriculumSection);
  const reviewItems = includeReviews ? reviewsVisible.map(toLandingPageReview) : [];
  const freeLabel = resolveFreeLabel(org, t.get('course.navItem.landing_page.pricing_section.free'));

  return {
    theme: landing.theme as OrgLandingPageTheme,
    orgName: org.name ?? '',
    logoUrl: org.avatarUrl ?? undefined,
    navItems: landingChrome.navItems.map((item) => ({
      ...item,
      href: resolveCourseNavHref(item.href)
    })),
    authAction: options.authAction,
    learnerAccount: options.learnerAccount,
    hero: {
      heading: course.title ?? landing.hero.heading,
      subheading: course.description ?? landing.hero.subheading,
      primaryAction: {
        label: pricingCtaLabel,
        href: paidEnrollClick ? undefined : options.enrollHref,
        onclick: paidEnrollClick,
        disabled: options.enrollDisabled
      },
      secondaryAction: { label: t.get('course.navItem.landing_page.course_content'), href: '#curriculum' },
      image: course.bannerImage || undefined,
      video: options.heroVideo,
      stats,
      eyebrow: landing.hero.eyebrow
    },
    socialProof: {
      rating: averageRating,
      lessons: totalLessons > 0 ? totalLessons : undefined,
      type: courseTypeLabel,
      hasCertificate
    },
    info: {
      requirements: includeRequirement ? (metadata?.requirements ?? undefined) : undefined,
      description: includeDescription ? (metadata?.description ?? undefined) : undefined,
      goals: includeGoals ? (metadata?.goals ?? undefined) : undefined,
      certificateUrl: includeCertificate ? metadata?.certificate?.templateUrl : undefined
    },
    curriculum: {
      grouped: course.content?.grouped ?? false,
      sections: curriculumSections
    },
    chips: {
      skills: metadata?.skills ?? undefined,
      tools: metadata?.tools ?? undefined
    },
    instructor: includeInstructor
      ? {
          name: instructor.name?.trim() || org.name || '',
          role: instructor.role || undefined,
          imgUrl: instructor.imgUrl || org.avatarUrl || undefined,
          description: instructor.description || undefined,
          coursesNo: instructor.coursesNo || undefined
        }
      : { name: '' },
    reviews: {
      items: reviewItems,
      averageRating
    },
    pricing: {
      cost: calcCourseCost(course),
      currency: course.currency ?? 'USD',
      discount: metadata?.discount,
      showDiscount: metadata?.showDiscount,
      ctaLabel: pricingCtaLabel,
      ctaHref: paidEnrollClick ? undefined : options.enrollHref,
      ctaOnclick: paidEnrollClick,
      ctaDisabled: options.enrollDisabled,
      reward: metadata?.reward?.show ? { show: true, description: metadata.reward.description ?? '' } : undefined
    },
    footer: landingChrome.footer,
    labels: {
      socialProofRatingLabel: t.get('course.navItem.landing_page.editor.reviews_form.rating'),
      socialProofLessonsLabel: t.get('course.navItem.landing_page.lessons'),
      socialProofTypeLabel: t.get('common.restricted_page.format'),
      socialProofCertificateLabel: t.get('course.navItem.landing_page.certificate'),
      curriculumEyebrow: t.get('course.navItem.landing_page.editor.title.curriculum'),
      curriculumHeading: t.get('course.navItem.landing_page.course_content'),
      lessonsLabel: (count) => t.get('courses.course_card.lessons_count', { count }),
      exercisesLabel: (count) => t.get('courses.course_card.exercises_count', { count }),
      standaloneLessonLabel: t.get('course.navItem.lessons.add_content_options.lesson_title'),
      standaloneExerciseLabel: t.get('course.navItem.lessons.add_content_options.exercise_title'),
      activitiesLabel: (count) => t.get('public_courses.activities', { count }),
      singleActivityModulesLabel: (count) => t.get('public_courses.modules', { count }),
      singleActivityCourseLabel: t.get('public_courses.course'),
      infoRequirementsHeading: t.get('course.navItem.landing_page.requirement'),
      infoDescriptionHeading: t.get('course.navItem.landing_page.description'),
      infoGoalsHeading: t.get('course.navItem.landing_page.learn'),
      infoCertificateHeading: t.get('course.navItem.landing_page.certificate'),
      instructorEyebrow: t.get('course.navItem.landing_page.instructor'),
      instructorHeading: t.get('course.navItem.landing_page.instructor'),
      reviewsEyebrow: t.get('course.navItem.landing_page.reviews'),
      reviewsHeading: t.get('course.navItem.landing_page.reviews'),
      pricingEyebrow,
      freeLabel,
      navAboutLabel: t.get('course.navItem.landing_page.editor.title.description'),
      navCurriculumLabel: t.get('course.navItem.landing_page.editor.title.curriculum'),
      navSkillsLabel: t.get('course.navItem.landing_page.editor.title.skills'),
      navInstructorLabel: t.get('course.navItem.landing_page.editor.title.instructor'),
      navReviewsLabel: t.get('course.navItem.landing_page.editor.title.reviews'),
      navPricingLabel: t.get('course.navItem.landing_page.editor.title.pricing'),
      factExercisesLabel: t.get('course.navItem.landing_page.exercises'),
      factActivitiesLabel: t.get('public_courses.activities_label'),
      factModulesLabel: t.get('public_courses.modules_label'),
      factIncludedLabel: t.get('common.restricted_page.included')
    }
  };
}
