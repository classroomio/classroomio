import { ContentType } from '@cio/utils/constants/content';
import type { StudentContentLockReason } from '$features/ai-assistant/utils/content-ask-ai-bar';
import type { Course, CourseContentItem } from './types';
import { getCourseContent, getOrderedNavigableContent } from './content';

export type LockedContentItem = {
  id: string;
  type: ContentType.Lesson | ContentType.Exercise | ContentType.Activity;
};

export function collectLockedContentItems(course: Course | null): LockedContentItem[] {
  const content = getCourseContent(course);

  const items = content.grouped ? content.sections.flatMap((section) => section.items) : content.items;

  return items.flatMap((item): LockedContentItem[] => {
    if ((item.isUnlocked ?? true) !== false) return [];

    switch (item.type) {
      case ContentType.Lesson:
        return [{ id: item.id, type: ContentType.Lesson }];
      case ContentType.Exercise:
        return [{ id: item.id, type: ContentType.Exercise }];
      case ContentType.Activity:
        return [{ id: item.id, type: ContentType.Activity }];
      case ContentType.Section:
      default:
        return [];
    }
  });
}

export function getStudentContentLockTitleKey(reason: StudentContentLockReason): string {
  if (reason === 'path_locked') {
    return 'course.navItem.lessons.content_path_locked_title';
  }

  if (reason === 'progression_locked') {
    return 'course.navItem.lessons.content_progression_locked_title';
  }

  return 'course.navItem.lessons.content_locked_title';
}

/** Label for an outline lock icon: held back by a learning path, by the teacher, or otherwise waiting on progression. */
export function getContentLockIndicatorLabelKey(
  isTeacherHeld: boolean,
  lockReason?: CourseContentItem['lockReason']
): string {
  if (lockReason === 'path_locked') return getStudentContentLockTitleKey('path_locked');

  return getStudentContentLockTitleKey(isTeacherHeld ? 'teacher_locked' : 'progression_locked');
}

export type StudentContentLockMessage = { key: string; values?: Record<string, string> };

export type StudentPathLock = { pathName: string; blockingCourseTitle: string | null };

/**
 * Returns the earliest required, incomplete item before the given item in course order: the one a learner must
 * finish before sequential progression opens it. Null when nothing earlier is blocking.
 */
export function findProgressionBlockingItem(
  course: Course | null,
  contentId: string,
  contentType: typeof ContentType.Lesson | typeof ContentType.Exercise | typeof ContentType.Activity
): CourseContentItem | null {
  for (const item of getOrderedNavigableContent(course)) {
    if (item.id === contentId && item.type === contentType) return null;

    if (item.completionPolicy !== 'none' && !item.isComplete) return item;
  }

  return null;
}

/**
 * Title of the item a learner must finish to open the given one, or null when there is none to point them to,
 * including when that item is itself held back by the teacher and so cannot be finished yet.
 */
export function getProgressionBlockingItemTitle(
  course: Course | null,
  contentId: string,
  contentType: typeof ContentType.Lesson | typeof ContentType.Exercise | typeof ContentType.Activity
): string | null {
  const blockingItem = findProgressionBlockingItem(course, contentId, contentType);
  if (!blockingItem || blockingItem.isUnlocked === false) return null;

  return blockingItem.title ?? null;
}

function getProgressionLockTypeKey(
  contentType?: typeof ContentType.Lesson | typeof ContentType.Exercise | typeof ContentType.Activity
): 'lesson' | 'exercise' | 'activity' {
  switch (contentType) {
    case ContentType.Exercise:
      return 'exercise';
    case ContentType.Activity:
      return 'activity';
    default:
      return 'lesson';
  }
}

/**
 * Message for a locked item, or for a whole course a learning path still locks. A path lock names the course to
 * finish and its path when `pathLock` is known, and needs no `contentType`.
 */
export function getStudentContentLockDescription(
  reason: StudentContentLockReason,
  contentType?: typeof ContentType.Lesson | typeof ContentType.Exercise | typeof ContentType.Activity,
  blockingItemTitle?: string | null,
  pathLock?: StudentPathLock | null
): StudentContentLockMessage {
  if (reason === 'path_locked') {
    if (pathLock?.blockingCourseTitle) {
      return {
        key: 'course.navItem.lessons.content_path_locked_description_named',
        values: { title: pathLock.blockingCourseTitle, path: pathLock.pathName }
      };
    }

    return {
      key: 'course.navItem.lessons.content_path_locked_description',
      values: { path: pathLock?.pathName ?? '' }
    };
  }

  if (reason === 'teacher_locked') {
    return { key: 'course.navItem.lessons.content_locked_description' };
  }

  const typeKey = getProgressionLockTypeKey(contentType);

  if (blockingItemTitle) {
    return {
      key: `course.navItem.lessons.content_progression_locked_description_named_${typeKey}`,
      values: { title: blockingItemTitle }
    };
  }

  return { key: `course.navItem.lessons.content_progression_locked_description_${typeKey}` };
}
