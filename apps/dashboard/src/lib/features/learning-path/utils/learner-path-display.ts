import {
  DEFAULT_EXERCISE_PASS_THRESHOLD,
  getPathCourseDueState,
  requirementNeedsExercise
} from '@cio/utils/functions/learning-path-course-rules';
import type { TLearningPathRequirementKind } from '@cio/utils/functions/learning-path-course-rules';

export interface TranslatableLabel {
  key: string;
  params?: Record<string, string | number>;
}

export type DueTone = 'upcoming' | 'due_soon' | 'overdue';

export interface DueLabel extends TranslatableLabel {
  tone: DueTone;
}

export interface LearnerRequirement {
  kind: TLearningPathRequirementKind;
  minProgressPercent: number | null;
  exercise: {
    title: string;
    passThreshold: number | null;
    passed: boolean;
    attemptsExhausted: boolean;
  } | null;
}

const MINUTES_PER_HOUR = 60;
const DEFAULT_MIN_PROGRESS_PERCENT = 100;

/** Translation key and params for a duration in minutes, or null when there is nothing to show. */
export function getDurationLabel(minutes: number | null | undefined): TranslatableLabel | null {
  if (!minutes || minutes <= 0) return null;

  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const remainingMinutes = minutes % MINUTES_PER_HOUR;

  if (hours === 0) return { key: 'learningPath.learner.duration.minutes', params: { minutes } };
  if (remainingMinutes === 0) return { key: 'learningPath.learner.duration.hours', params: { hours } };

  return { key: 'learningPath.learner.duration.hours_minutes', params: { hours, minutes: remainingMinutes } };
}

/** What counts as done in the path when it is not plain course completion, or null for course completion. */
export function getRequirementLabel(requirement: LearnerRequirement | null | undefined): TranslatableLabel | null {
  if (!requirement) return null;

  const progress = requirement.minProgressPercent ?? DEFAULT_MIN_PROGRESS_PERCENT;
  const exercise = requirement.exercise;
  const passThreshold = exercise?.passThreshold ?? DEFAULT_EXERCISE_PASS_THRESHOLD;

  switch (requirement.kind) {
    case 'course_completion':
      return null;
    case 'none':
      return { key: 'learningPath.learner.requirement.none' };
    case 'progress':
      return { key: 'learningPath.learner.requirement.progress', params: { progress } };
    case 'exercise':
      if (!exercise) return null;

      return {
        key: 'learningPath.learner.requirement.exercise',
        params: { title: exercise.title, passThreshold }
      };
    case 'progress_and_exercise':
      if (!exercise) return { key: 'learningPath.learner.requirement.progress', params: { progress } };

      return {
        key: 'learningPath.learner.requirement.progress_and_exercise',
        params: { progress, title: exercise.title, passThreshold }
      };
  }
}

/** Whether the learner used every attempt on the required exercise without passing it. */
export function isRequirementBlocked(requirement: LearnerRequirement | null | undefined): boolean {
  if (!requirement || !requirementNeedsExercise(requirement.kind)) return false;

  const exercise = requirement.exercise;

  return Boolean(exercise && exercise.attemptsExhausted && !exercise.passed);
}

/** Countdown or overdue label for a course due date, or null when nothing is due. */
export function getDueLabel(dueAt: string | null | undefined, isComplete: boolean, now = new Date()): DueLabel | null {
  const due = getPathCourseDueState(dueAt ?? null, isComplete, now);

  switch (due.state) {
    case 'none':
    case 'met':
      return null;
    case 'upcoming':
      return { key: 'learningPath.learner.due.in_days', params: { count: due.daysRemaining }, tone: 'upcoming' };
    case 'due_soon':
      return { key: 'learningPath.learner.due.in_hours', params: { count: due.hoursRemaining }, tone: 'due_soon' };
    case 'overdue':
      if (due.daysOverdue >= 1) {
        return { key: 'learningPath.learner.due.overdue_days', params: { count: due.daysOverdue }, tone: 'overdue' };
      }

      return { key: 'learningPath.learner.due.overdue_hours', params: { count: due.hoursOverdue }, tone: 'overdue' };
  }
}

/** Whether a due date has passed. */
export function isPastDue(dueAt: string | null | undefined, now = new Date()): boolean {
  return Boolean(dueAt) && new Date(dueAt as string).getTime() < now.getTime();
}

/** Comma-separated author names, or an empty string. */
export function formatAuthorNames(authors: Array<{ name: string }> | null | undefined): string {
  return (authors ?? [])
    .map((author) => author.name.trim())
    .filter(Boolean)
    .join(', ');
}

/** Distinct tags across paths, ordered by name. */
export function collectPathTags<T extends { slug: string; name: string }>(paths: Array<{ tags?: T[] | null }>): T[] {
  const bySlug = new Map<string, T>();
  for (const path of paths) {
    for (const tag of path.tags ?? []) {
      if (!bySlug.has(tag.slug)) bySlug.set(tag.slug, tag);
    }
  }

  return [...bySlug.values()].sort((left, right) => left.name.localeCompare(right.name));
}

/** Parses the comma-separated `tags` URL param into distinct slugs. */
export function parseTagSlugs(value: string | null | undefined): string[] {
  return [
    ...new Set(
      (value ?? '')
        .split(',')
        .map((slug) => slug.trim())
        .filter(Boolean)
    )
  ];
}

/** Due date as a short localized date, or an empty string for an invalid date. */
export function formatDueDate(dueAt: string, locale: string): string {
  const date = new Date(dueAt);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}
