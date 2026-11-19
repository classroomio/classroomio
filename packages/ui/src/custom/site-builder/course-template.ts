import type { TPublicSiteCourse, TPublicSiteCourseSection } from '@cio/utils/validation/site';
import { isCourseFree } from '@cio/utils/functions/course-cost';

import type { CourseCurriculumSection } from '../org-landing-page/types';
import type { SiteCourseTemplateData } from './types';

export const SITE_COURSE_LABELS = {
  enroll: 'Enroll Now',
  buy: 'Buy Now',
  continueLearning: 'Continue learning',
  courseContent: 'Course content',
  lessons: 'lessons',
  rating: 'Rating',
  certificate: 'Certificate',
  included: 'Included',
  format: 'Format',
  selfPaced: 'Self paced',
  untitledLesson: 'Untitled lesson',
  types: {
    SELF_PACED: 'Self-paced',
    LIVE_CLASS: 'Live class',
    COMPLIANCE: 'Compliance',
    PUBLIC: 'Public'
  } as Record<string, string>
};

export type SiteCourseLabels = typeof SITE_COURSE_LABELS;

export type SiteCourseTemplateInput = {
  course: TPublicSiteCourse;
  orgName: string;
  orgAvatarUrl?: string | null;
  enrollHref: string;
  /** Where an enrolled learner goes instead of the enroll page. Set once the viewer is known to belong to the course. */
  continueHref?: string;
  labels?: SiteCourseLabels;
};

const SECTION_KEYS = {
  requirement: '#requirement',
  description: '#description',
  goals: '#goals',
  certificate: '#certificate',
  reviews: '#reviews',
  instructor: '#instructor'
} as const;

function toCurriculumSection(section: TPublicSiteCourseSection, labels: SiteCourseLabels): CourseCurriculumSection {
  const title = section.title || labels.untitledLesson;

  if (section.standalone) {
    return {
      id: section.id,
      title,
      lessons: section.standalone === 'lesson' ? [{ id: section.id, title }] : [],
      exerciseCount: section.standalone === 'exercise' ? 1 : 0,
      items: [],
      standalone: section.standalone
    };
  }

  const items = section.items.map((item) => ({ ...item, title: item.title || labels.untitledLesson }));

  return {
    id: section.id,
    title,
    lessons: items
      .filter((item) => item.kind === 'lesson')
      .map(({ id, title: lessonTitle }) => ({ id, title: lessonTitle })),
    exerciseCount: items.filter((item) => item.kind === 'exercise').length,
    items
  };
}

/**
 * Builds what the course-template blocks read from one public course: the same fields, visibility rules and labels
 * the dashboard's course landing page uses. The enroll button links to `enrollHref`, and switches to `continueHref` for a
 * learner who already belongs to the course. A course whose self-enrollment is closed shows a disabled button.
 */
export function buildSiteCourseTemplateData(input: SiteCourseTemplateInput): SiteCourseTemplateData {
  const { course, orgName, orgAvatarUrl, enrollHref, continueHref } = input;
  const labels = input.labels ?? SITE_COURSE_LABELS;
  const isVisible = (key: string, fallback = true) =>
    typeof course.sectionDisplay[key] === 'boolean' ? course.sectionDisplay[key] : fallback;

  const sections = course.sections.map((section) => toCurriculumSection(section, labels));
  const lessonCount = sections.reduce((total, section) => total + section.lessons.length, 0);
  const reviewItems = isVisible(SECTION_KEYS.reviews, course.reviews.length > 0)
    ? course.reviews.map((review, index) => ({
        id: 'review-' + (review.id || index),
        name: review.name || 'Anonymous',
        avatarUrl: review.avatarUrl || undefined,
        rating: review.rating,
        description: review.description,
        createdAt: review.createdAt === null ? undefined : new Date(review.createdAt).toISOString()
      }))
    : [];
  const averageRating =
    course.reviews.length > 0
      ? course.reviews.reduce((sum, review) => sum + (review.rating || 0), 0) / course.reviews.length
      : undefined;
  const typeLabel = course.type ? (labels.types[course.type] ?? course.type) : labels.selfPaced;
  const isFree = isCourseFree(course.cost);
  const isEnrolled = continueHref !== undefined;
  const ctaLabel = isEnrolled ? labels.continueLearning : isFree ? labels.enroll : labels.buy;
  const ctaHref = isEnrolled ? continueHref : enrollHref;
  const ctaDisabled = !isEnrolled && !course.isSelfEnrollmentOpen;
  const instructor = course.instructor;
  const stats = [
    { label: labels.lessons, value: String(lessonCount) },
    averageRating === undefined ? null : { label: labels.rating, value: averageRating.toFixed(1) },
    course.hasCertificate ? { label: labels.certificate, value: labels.included } : null
  ].filter((entry): entry is { label: string; value: string } => entry !== null);

  return {
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
      description: course.description,
      bannerImage: course.bannerImage,
      type: course.type ?? undefined,
      typeLabel,
      cost: course.cost,
      currency: course.currency,
      lessonCount,
      metadata: { discount: course.discount, showDiscount: course.showDiscount }
    },
    hero: {
      heading: course.title,
      subheading: course.description,
      primaryAction: { label: ctaLabel, href: ctaHref, disabled: ctaDisabled },
      secondaryAction: { label: labels.courseContent, href: '#curriculum' },
      image: course.bannerImage || undefined,
      stats
    },
    socialProof: {
      rating: averageRating,
      lessons: lessonCount > 0 ? lessonCount : undefined,
      type: typeLabel,
      hasCertificate: course.hasCertificate
    },
    info: {
      requirements: isVisible(SECTION_KEYS.requirement) ? (course.requirements ?? undefined) : undefined,
      description: isVisible(SECTION_KEYS.description) ? (course.overview ?? undefined) : undefined,
      goals: isVisible(SECTION_KEYS.goals) ? (course.goals ?? undefined) : undefined,
      certificateUrl:
        isVisible(SECTION_KEYS.certificate) && course.certificateTemplateUrl ? course.certificateTemplateUrl : undefined
    },
    curriculum: { grouped: course.grouped, sections },
    chips: {
      skills: course.skills.length > 0 ? course.skills : undefined,
      tools: course.tools.length > 0 ? course.tools : undefined
    },
    instructor: isVisible(SECTION_KEYS.instructor)
      ? {
          name: instructor?.name || orgName,
          role: instructor?.role ?? undefined,
          imgUrl: instructor?.imgUrl || orgAvatarUrl || undefined,
          description: instructor?.description ?? undefined,
          coursesNo: instructor?.coursesNo ?? undefined
        }
      : { name: '' },
    reviews: { items: reviewItems, averageRating },
    pricing: {
      cost: course.cost,
      currency: course.currency,
      discount: course.discount,
      showDiscount: course.showDiscount,
      ctaLabel,
      ctaHref,
      ctaDisabled,
      reward: course.reward ?? undefined
    },
    facts: {
      type: typeLabel,
      lessons: lessonCount > 0 ? String(lessonCount) : undefined,
      certificate: course.hasCertificate ? labels.included : undefined
    }
  };
}
