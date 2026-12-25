import { getCourseSectionById } from '@cio/db/queries/course';
import { getLessonById } from '@cio/db/queries/lesson';
import { AppError, ErrorCodes } from '@api/utils/errors';

/** Throws 404 when the section or lesson a course item is placed under belongs to a different course. */
export async function assertPlacementBelongsToCourse(
  courseId: string,
  placement: { sectionId?: string | null; lessonId?: string | null }
) {
  if (placement.sectionId) {
    const section = await getCourseSectionById(placement.sectionId);
    if (!section || section.courseId !== courseId) {
      throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
    }
  }

  if (placement.lessonId) {
    const lesson = await getLessonById(placement.lessonId);
    if (!lesson || lesson.courseId !== courseId) {
      throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
    }
  }
}
