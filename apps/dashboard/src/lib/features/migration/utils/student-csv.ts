import Papa from 'papaparse';
import * as z from 'zod';

import { ZPublicApiAddMigrationStudents } from '@cio/utils/validation/public-api';
import type { MigrationCourseTarget, MigrationStudentInput, StudentCsvParseResult } from './types';

const STUDENT_CSV_MAX_BYTES = 5 * 1024 * 1024;
const STUDENT_CSV_MAX_ROWS = 5000;
const STUDENT_CSV_MAX_STUDENTS = 1000;
const STUDENT_EMAIL = z.email().max(254);

export async function parseMigrationStudentsCsv(
  file: File,
  courses: MigrationCourseTarget[]
): Promise<StudentCsvParseResult> {
  if (file.size > STUDENT_CSV_MAX_BYTES) return { success: false, code: 'file_too_large' };

  let contents: string;
  try {
    contents = await file.text();
  } catch (error) {
    console.error('parseMigrationStudentsCsv read error:', error);
    return { success: false, code: 'invalid_csv' };
  }

  const parsed = Papa.parse<Record<string, string>>(contents, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim().toLowerCase()
  });
  if (parsed.errors.length > 0) return { success: false, code: 'invalid_csv' };
  if (parsed.data.length === 0) return { success: false, code: 'empty_csv' };
  if (parsed.data.length > STUDENT_CSV_MAX_ROWS) return { success: false, code: 'too_many_rows' };

  const fields = new Set(parsed.meta.fields ?? []);
  if (!['email', 'name', 'course'].every((field) => fields.has(field))) {
    return { success: false, code: 'missing_columns' };
  }

  const students = new Map<string, MigrationStudentInput>();
  for (const [index, row] of parsed.data.entries()) {
    const email = row.email?.trim().toLowerCase() ?? '';
    const name = row.name?.trim() ?? '';
    const course = row.course?.trim() ?? '';
    const rowNumber = index + 2;

    if (!email || !course) return { success: false, code: 'missing_fields', row: rowNumber };
    if (!STUDENT_EMAIL.safeParse(email).success) return { success: false, code: 'invalid_email', row: rowNumber };

    const matchingCoursesById = courses.filter((item) => item.sourceId.toLowerCase() === course.toLowerCase());
    const matchingCourses =
      matchingCoursesById.length > 0
        ? matchingCoursesById
        : courses.filter((item) => item.title.trim().toLowerCase() === course.toLowerCase());
    if (matchingCourses.length === 0) return { success: false, code: 'unknown_course', row: rowNumber };
    if (matchingCourses.length > 1) return { success: false, code: 'ambiguous_course', row: rowNumber };

    const courseSourceId = matchingCourses[0]?.sourceId;
    if (!courseSourceId) return { success: false, code: 'unknown_course', row: rowNumber };
    const existing = students.get(email);
    if (existing && name && existing.name && existing.name !== name) {
      return { success: false, code: 'conflicting_name', row: rowNumber };
    }

    if (existing) {
      existing.name ||= name || undefined;
      if (!existing.enrollments.some((enrollment) => enrollment.courseSourceId === courseSourceId)) {
        existing.enrollments.push({ courseSourceId });
      }
      continue;
    }

    students.set(email, {
      sourceId: email,
      email,
      ...(name ? { name } : {}),
      enrollments: [{ courseSourceId }]
    });
    if (students.size > STUDENT_CSV_MAX_STUDENTS) return { success: false, code: 'too_many_students' };
  }

  const result = ZPublicApiAddMigrationStudents.safeParse({ students: [...students.values()] });
  if (!result.success) return { success: false, code: 'invalid_csv' };

  return { success: true, students: result.data.students };
}
