import type { CourseMembers, SubmissionAnswer } from './types';

import type { AnswerData } from '@cio/question-types';
import type { Question } from '../types';
import type { TActivityKind } from '@cio/utils/constants/activity';

import { ROUTES } from './constants';
import { isSingleActivityCourse } from './course-format';
import { page } from '$app/state';

const PATH_VISIT_PREFIX_RE = /^\/paths\/([^/]+)\/courses(?:\/|$)/;

export function getPathPublicIdFromPath(pathname: string = page.url.pathname): string | null {
  const match = pathname.match(PATH_VISIT_PREFIX_RE);

  return match ? match[1] : null;
}

export function getCourseRouteBase(pathname: string = page.url.pathname): string {
  const publicId = getPathPublicIdFromPath(pathname);

  return publicId ? `/paths/${publicId}/courses` : `/${ROUTES.COURSES}`;
}

const SINGLE_ACTIVITY_NAV_LABEL_KEYS: Record<TActivityKind, string> = {
  scorm: 'course.navItems.nav_package'
};

export function getSingleActivityNavLabelKey(kind?: TActivityKind | string | null): string {
  if (kind && kind in SINGLE_ACTIVITY_NAV_LABEL_KEYS) {
    return SINGLE_ACTIVITY_NAV_LABEL_KEYS[kind as TActivityKind];
  }

  return 'course.navItems.nav_package';
}

export function getGroupMemberId(people: CourseMembers, profileId: string): string | undefined {
  const groupMember = people.find((person) => person.profileId === profileId);

  return groupMember?.id;
}

export function getNavItemRoute(courseId, routeId?: string, base?: string) {
  const path = `${base ?? getCourseRouteBase()}/${courseId}`;

  if (!routeId) {
    return path;
  }

  return `${path}/${routeId}`;
}

export function getLessonsRoute(courseId, lessonId?: string, base?: string) {
  const path = getNavItemRoute(courseId, ROUTES.LESSONS, base);

  if (!lessonId) {
    return path;
  }

  return `${path}/${lessonId}`;
}

export function getActiveCourseNavKey(
  pathname: string,
  courseId: string,
  courseOrFormat?: { format?: string | null } | string | null | undefined,
  activityKind?: TActivityKind | string | null
): string | null {
  if (!courseId) return null;

  const normalized = pathname.replace(PATH_VISIT_PREFIX_RE, `/${ROUTES.COURSES}/`);
  const base = `/${ROUTES.COURSES}/${courseId}`;
  if (!normalized.startsWith(base)) return null;

  const rest = normalized.slice(base.length).replace(/^\//, '');
  const segment = rest.split('/')[0];

  if (!segment) return 'course.navItems.nav_news_feed';
  if (segment === ROUTES.LESSONS || segment === 'exercises') return 'course.navItems.nav_content';
  if (segment === 'activities') {
    const isSingle =
      typeof courseOrFormat === 'string'
        ? courseOrFormat === 'single_activity'
        : isSingleActivityCourse(courseOrFormat);

    return isSingle ? getSingleActivityNavLabelKey(activityKind) : 'course.navItems.nav_content';
  }
  if (segment === 'analytics') return 'course.navItems.nav_analytics';
  if (segment === 'attendance') return 'course.navItems.nav_attendance';
  if (segment === 'submissions') return 'course.navItems.nav_submissions';
  if (segment === 'marks') return 'course.navItems.nav_marks';
  if (segment === 'compliance') return 'course.navItems.nav_compliance';
  if (segment === 'certificates') return 'course.navItems.nav_certificates';
  if (segment === 'landingpage') return 'course.navItems.nav_landing_page';
  if (segment === 'people') return 'course.navItems.nav_people';
  if (segment === 'ai-tutor') return 'course.navItems.nav_ai_tutor';
  if (segment === 'settings') return 'course.navItems.nav_settings';

  return null;
}

export function getLectureNo(index, initNo = '0') {
  if (index <= 9) {
    return `${initNo}${index}`;
  }

  return index;
}

/** Content counts used for progress: track only items that count toward completion. */
export function getCourseProgressCounts(course: {
  lessonCount?: number | null;
  exerciseCount?: number | null;
  activityCount?: number | null;
  progressLessonCount?: number | null;
  progressExerciseCount?: number | null;
}): { lessons: number; exercises: number; activities: number } {
  const lessons =
    typeof course.progressLessonCount === 'number' ? course.progressLessonCount : (course.lessonCount ?? 0);
  const exercises =
    typeof course.progressExerciseCount === 'number' ? course.progressExerciseCount : (course.exerciseCount ?? 0);
  const activities = course.activityCount ?? 0;

  return { lessons, exercises, activities };
}

/**
 * Calculates the completion percentage of lessons.
 */
export function calcProgressRate(progressRate?: number, totalLessons?: number): number {
  if (!progressRate || !totalLessons) {
    return 0;
  }

  return Math.round((progressRate / totalLessons) * 100);
}

/**
 * Calculates combined course progress from lessons, exercises and activities.
 * Uses (lessonsCompleted + exercisesCompleted + activitiesCompleted) /
 * (totalLessons + totalExercises + totalActivities) when all exist.
 * Falls back to lesson-only progress when there are no exercises or activities.
 */
export function calcCourseProgress(params: {
  lessonsCompleted: number;
  totalLessons: number;
  exercisesCompleted?: number;
  totalExercises?: number;
  activitiesCompleted?: number;
  totalActivities?: number;
}): number {
  const {
    lessonsCompleted,
    totalLessons,
    exercisesCompleted = 0,
    totalExercises = 0,
    activitiesCompleted = 0,
    totalActivities = 0
  } = params;
  const totalItems = totalLessons + totalExercises + totalActivities;
  if (totalItems === 0) return 0;

  const completedItems = lessonsCompleted + exercisesCompleted + activitiesCompleted;

  return Math.round((completedItems / totalItems) * 100);
}

export function formatAnswers(data: {
  questions: Question[];
  answers: SubmissionAnswer[];
}): Record<string, AnswerData> {
  const answers: Record<string, AnswerData> = {};
  const questionKeyById: Record<string, string> = {};

  for (const question of data.questions) {
    const key = question.name ? String(question.name) : String(question.id);
    questionKeyById[String(question.id)] = key;
  }

  for (const answer of data.answers) {
    const questionKey = questionKeyById[String(answer.questionId)];
    if (questionKey && answer.answerData) {
      answers[questionKey] = answer.answerData;
    }
  }

  return answers;
}
