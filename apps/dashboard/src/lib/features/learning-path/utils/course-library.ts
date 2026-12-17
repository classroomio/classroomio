import type { EnrolledCourse } from '$features/lms/utils/types';
import type { CourseLibraryItem, CourseStatus } from '../components/types';

/**
 * Maps a course row of the enrolled feed to its My Learning card, using the
 * feed's own progress. The feed lists unfinished courses only, so a card is
 * either not started or in progress.
 */
export function toCourseLibraryItem(course: EnrolledCourse): CourseLibraryItem {
  const status: CourseStatus = course.progress > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';

  return {
    id: course.id,
    title: course.title,
    description: course.description ?? '',
    coverImage: course.logo || undefined,
    status,
    progressPercent: course.progress,
    progressRate: course.progressRate ?? 0,
    partOfPath: null,
    href: `/courses/${course.id}/lessons?next=true`,
    lessonCount: course.lessonCount ?? undefined,
    exerciseCount: course.exerciseCount ?? undefined,
    courseType: course.type ?? undefined
  };
}
