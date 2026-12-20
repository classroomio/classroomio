import type { Translator } from '@/feature/i18n/helpers/translate';
import type { en } from '@/feature/learning-path/translations/en';
import type { EnrolledPath, LearnerPathCourse } from '@/feature/learning-path/types/learning-path';

type PathTranslator = Translator<typeof en>;

export function pathProgressLabel(
  path: Pick<EnrolledPath, 'completedAt' | 'completedCourseCount' | 'courseCount'>,
  t: PathTranslator
) {
  if (path.completedAt) return t('pathCompleted');

  return t('coursesComplete', { completed: path.completedCourseCount, total: path.courseCount });
}

/** "40% complete · 3 courses", or the completed or not-started state with the course count. */
export function enrolledPathMeta(
  path: Pick<EnrolledPath, 'completedAt' | 'progressPercent' | 'courseCount'>,
  t: PathTranslator,
  formatPercent: (value: number) => string
) {
  const state = path.completedAt
    ? t('pathCompleted')
    : path.progressPercent > 0
      ? t('percentComplete', { percent: formatPercent(path.progressPercent) })
      : t('stateNotStarted');

  return `${state} · ${t('courseCount', { count: path.courseCount })}`;
}

export function pathCourseStateLabel(course: LearnerPathCourse, t: PathTranslator) {
  if (course.state === 'locked') {
    return course.blockedBy ? t('finishToUnlock', { course: course.blockedBy.title }) : t('stateLocked');
  }
  if (course.state === 'completed') return t('stateCompleted');
  if (course.state === 'in_progress') return t('stateInProgress');

  return t('stateNotStarted');
}
