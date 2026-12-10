import type { EnrolledCourse } from '$features/lms/utils/types';
import type { CourseLibraryItem, CourseStatus } from '../components/types';

function getCourseLibraryStatus(course: EnrolledCourse): CourseStatus {
  if (course.isComplete) return 'COMPLETED';

  return course.progress > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
}

/** Maps a course row of the enrolled feed to its My Learning card, using the feed's own progress. */
export function toCourseLibraryItem(course: EnrolledCourse): CourseLibraryItem {
  const status = getCourseLibraryStatus(course);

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
