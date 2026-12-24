import dayjs from 'dayjs';
import type { LearningPathCourseItem } from './types';

/** `YYYY-MM-DD` for a date input, from a stored timestamp. Empty when there is none. */
export function toDateInputValue(value: string | null | undefined): string {
  if (!value) return '';

  const date = dayjs(value);

  return date.isValid() ? date.format('YYYY-MM-DD') : '';
}

/** End of the chosen day in the admin's time zone, as an ISO timestamp; null for an empty input. */
export function fromDateInputValue(value: string): string | null {
  if (!value) return null;

  const date = dayjs(value);

  return date.isValid() ? date.endOf('day').toISOString() : null;
}

export interface TTranslatedLabel {
  key: string;
  params?: Record<string, string | number>;
}

/** What counts as done for a slot, or null when it is plain course completion. */
export function requirementLabel(course: LearningPathCourseItem): TTranslatedLabel | null {
  const { requirement, requiredExercise } = course;
  const exercise = requiredExercise?.title ?? '';

  switch (requirement.kind) {
    case 'course_completion':
      return null;
    case 'progress':
      return {
        key: 'learningPath.course_settings.chip.progress',
        params: { percent: requirement.minProgressPercent ?? 100 }
      };
    case 'exercise':
      return { key: 'learningPath.course_settings.chip.exercise', params: { exercise } };
    case 'progress_and_exercise':
      return {
        key: 'learningPath.course_settings.chip.progress_and_exercise',
        params: { percent: requirement.minProgressPercent ?? 100, exercise }
      };
    case 'none':
      return { key: 'learningPath.course_settings.chip.none' };
  }
}

/** The slot's due date setting, or null when it has none. */
export function dueLabel(course: LearningPathCourseItem): TTranslatedLabel | null {
  switch (course.dueKind) {
    case 'none':
      return null;
    case 'absolute': {
      const formattedDate = course.dueDate ? dayjs(course.dueDate).format('MMM D, YYYY') : '';

      return {
        key: 'learningPath.course_settings.chip.due_on',
        params: { date: formattedDate }
      };
    }
    case 'relative_to_enrolment':
      return { key: 'learningPath.course_settings.chip.due_after_enrolment', params: { days: course.dueDays ?? 0 } };
    case 'relative_to_unlock':
      return { key: 'learningPath.course_settings.chip.due_after_unlock', params: { days: course.dueDays ?? 0 } };
  }
}
