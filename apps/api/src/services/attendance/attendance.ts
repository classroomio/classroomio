import { AppError, ErrorCodes } from '@api/utils/errors';
import { getAttendanceByCourseId, getAttendanceByStudentAndLesson, upsertAttendance } from '@cio/db/queries/attendance';
import { getCourseMember } from '@cio/db/queries/course';
import { getLessonRowById } from '@cio/db/queries/lesson';
import type { TGroupAttendance, TNewGroupAttendance } from '@cio/db/types';
import { ROLE } from '@cio/utils/constants';
import { isValidUuid } from '@cio/utils/validation';
import type { TAttendanceUpsert } from '@cio/utils/validation/attendance';

/**
 * Lists attendance records for a course
 * @param courseId Course ID
 * @param lessonId Optional lesson ID filter
 * @returns Array of attendance records
 */
export async function listAttendance(courseId: string, lessonId?: string): Promise<TGroupAttendance[]> {
  try {
    return await getAttendanceByCourseId(courseId, lessonId);
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list attendance',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

async function assertAttendanceTargetsInCourse(courseId: string, data: TAttendanceUpsert) {
  if (!isValidUuid(data.lessonId) || !isValidUuid(data.studentId)) {
    throw new AppError('Lesson or student not found in this course', ErrorCodes.NOT_FOUND, 404);
  }

  const [lesson, student] = await Promise.all([
    getLessonRowById(data.lessonId),
    getCourseMember(courseId, data.studentId)
  ]);

  if (lesson?.courseId !== courseId) {
    throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
  }

  if (student?.roleId !== ROLE.STUDENT) {
    throw new AppError('Student not found in this course', ErrorCodes.NOT_FOUND, 404);
  }
}

/**
 * Creates or updates an attendance record for a student of the given course
 * @param courseId Course the lesson and student must belong to; overrides `data.courseId`
 * @param data Attendance data
 * @returns Created or updated attendance record
 * @throws 404 when the lesson or student is not part of the course
 */
export async function upsertAttendanceService(courseId: string, data: TAttendanceUpsert): Promise<TGroupAttendance> {
  try {
    await assertAttendanceTargetsInCourse(courseId, data);

    const attendanceData: TNewGroupAttendance = {
      courseId,
      lessonId: data.lessonId,
      studentId: data.studentId,
      isPresent: data.isPresent
    };

    return await upsertAttendance(attendanceData);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to upsert attendance',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}
