import { getCourseOutline } from '@cio/utils/functions/course-content';
import type { Course, CourseContentItem, CourseContentSection } from './types';
import { getCourseRouteBase } from './functions';
import { ExerciseIcon, LessonIcon, PackageCheckIcon } from '@cio/ui/custom/moving-icons';

import { ContentType as CourseContentType } from '@cio/utils/constants/content';
import { flattenNavigableItems } from '@cio/utils/functions/course-progression';
import TableOfContentsIcon from '@lucide/svelte/icons/table-of-contents';

export type ContentItem = CourseContentItem;
export type ContentSection = CourseContentSection;

export type MentionableContent = {
  id: string;
  title: string;
  type: CourseContentType;
};

export const CONTENT_DEFINITIONS = {
  [CourseContentType.Section]: {
    label: 'Section',
    icon: TableOfContentsIcon
  },
  [CourseContentType.Lesson]: {
    label: 'Lesson',
    icon: LessonIcon
  },
  [CourseContentType.Exercise]: {
    label: 'Exercise',
    icon: ExerciseIcon
  },
  [CourseContentType.Activity]: {
    label: 'SCORM package',
    icon: PackageCheckIcon
  }
} as const;

const EMPTY_CONTENT = {
  grouped: false,
  sections: [] as ContentSection[],
  items: [] as ContentItem[]
};

export function getContentRoute(courseId: string, item: { id: string; type: string }, base?: string) {
  const root = `${base ?? getCourseRouteBase()}/${courseId}`;

  if (item.type === CourseContentType.Lesson) {
    return `${root}/lessons/${item.id}`;
  }

  if (item.type === CourseContentType.Exercise) {
    return `${root}/exercises/${item.id}`;
  }

  if (item.type === CourseContentType.Activity) {
    return `${root}/activities/${item.id}`;
  }

  if (item.type === CourseContentType.Section) {
    return `${root}/lessons#section-${item.id}`;
  }

  return '';
}

export function getContentEditRoute(courseId: string, item: { id: string; type: string }) {
  const route = getContentRoute(courseId, item);
  if (item.type === CourseContentType.Lesson || item.type === CourseContentType.Activity) {
    return `${route}?mode=edit`;
  }

  if (item.type === CourseContentType.Exercise) return `${route}?tab=questions`;

  return route;
}

export function getCourseContent(course: Course | null) {
  return course?.content ?? EMPTY_CONTENT;
}

const NAVIGABLE_CONTENT_TYPES = [
  CourseContentType.Lesson,
  CourseContentType.Exercise,
  CourseContentType.Activity
] as const;

export type ContentProgress = {
  lessonsTotal: number;
  lessonsComplete: number;
  exercisesTotal: number;
  exercisesComplete: number;
  activitiesTotal: number;
  activitiesComplete: number;
  total: number;
  completed: number;
  percent: number;
};

export function getContentItemsProgress(items: ContentItem[]): ContentProgress {
  const progressItems = items.filter((item) => item.completionPolicy !== 'none');
  const lessons = progressItems.filter((item) => item.type === CourseContentType.Lesson);
  const exercises = progressItems.filter((item) => item.type === CourseContentType.Exercise);
  const activities = items.filter((item) => item.type === CourseContentType.Activity);
  const lessonsComplete = lessons.filter((item) => item.isComplete).length;
  const exercisesComplete = exercises.filter((item) => item.isComplete).length;
  const activitiesComplete = activities.filter((item) => item.isComplete).length;
  const total = lessons.length + exercises.length + activities.length;
  const completed = lessonsComplete + exercisesComplete + activitiesComplete;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  return {
    lessonsTotal: lessons.length,
    lessonsComplete,
    exercisesTotal: exercises.length,
    exercisesComplete,
    activitiesTotal: activities.length,
    activitiesComplete,
    total,
    completed,
    percent
  };
}

/** Counts all lessons and exercises, including optional items. */
export function getContentItemCount(items: ContentItem[]): number {
  return items.filter((item) => item.type === CourseContentType.Lesson || item.type === CourseContentType.Exercise)
    .length;
}

export function getCourseProgress(course: Course | null): ContentProgress {
  const content = getCourseContent(course);
  const items = content.grouped ? content.sections.flatMap((section) => section.items) : content.items;
  return getContentItemsProgress(items);
}

export function getOrderedNavigableContent(course: Course | null): ContentItem[] {
  const content = getCourseContent(course);
  const flattenedItems = flattenNavigableItems(content);

  return flattenedItems.filter((item) =>
    NAVIGABLE_CONTENT_TYPES.includes(item.type as (typeof NAVIGABLE_CONTENT_TYPES)[number])
  );
}

/**
 * Flat list of mentionable content for the AI chat @ menu.
 * Includes sections (when grouped) interleaved with their lessons/exercises in display order.
 */
export function getMentionableContent(course: Course | null): MentionableContent[] {
  const content = getCourseContent(course);

  if (!content.grouped) {
    return content.items
      .filter((item) => NAVIGABLE_CONTENT_TYPES.includes(item.type as (typeof NAVIGABLE_CONTENT_TYPES)[number]))
      .map((item) => ({ id: item.id, title: item.title, type: item.type as CourseContentType }));
  }

  const result: MentionableContent[] = [];

  for (const entry of getCourseOutline(content)) {
    if (entry.kind === 'item') {
      if (NAVIGABLE_CONTENT_TYPES.includes(entry.item.type as (typeof NAVIGABLE_CONTENT_TYPES)[number])) {
        result.push({ id: entry.item.id, title: entry.item.title, type: entry.item.type as CourseContentType });
      }
      continue;
    }

    const section = entry.section;
    result.push({ id: section.id, title: section.title, type: CourseContentType.Section });
    for (const item of section.items) {
      if (NAVIGABLE_CONTENT_TYPES.includes(item.type as (typeof NAVIGABLE_CONTENT_TYPES)[number])) {
        result.push({ id: item.id, title: item.title, type: item.type as CourseContentType });
      }
    }
  }

  return result;
}
