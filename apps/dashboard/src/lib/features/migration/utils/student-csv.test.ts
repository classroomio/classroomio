import { describe, expect, it } from 'vitest';

import { parseMigrationStudentsCsv } from './student-csv';

const courses = [
  { sourceId: 'course-1', title: 'Biology' },
  { sourceId: 'course-2', title: 'Chemistry' }
];

function csvFile(contents: string) {
  return new File([contents], 'students.csv', { type: 'text/csv' });
}

describe('parseMigrationStudentsCsv', () => {
  it('groups rows by normalized email and maps course titles to source IDs', async () => {
    const result = await parseMigrationStudentsCsv(
      csvFile('email,name,course\nStudent@example.com,A Student,Biology\nstudent@example.com,A Student,course-2'),
      courses
    );

    expect(result).toEqual({
      success: true,
      students: [
        {
          sourceId: 'student@example.com',
          email: 'student@example.com',
          name: 'A Student',
          enrollments: [{ courseSourceId: 'course-1' }, { courseSourceId: 'course-2' }]
        }
      ]
    });
  });

  it('reports the row when a course does not match the analyzed package', async () => {
    const result = await parseMigrationStudentsCsv(
      csvFile('email,name,course\nstudent@example.com,Student,History'),
      courses
    );

    expect(result).toEqual({ success: false, code: 'unknown_course', row: 2 });
  });

  it('requires all documented headers before reading rows', async () => {
    const result = await parseMigrationStudentsCsv(csvFile('email,course\nstudent@example.com,Biology'), courses);

    expect(result).toEqual({ success: false, code: 'missing_columns' });
  });

  it('rejects more unique students than the API accepts in one request', async () => {
    const rows = Array.from({ length: 1001 }, (_, index) => `student${index}@example.com,Student,Biology`);
    const result = await parseMigrationStudentsCsv(csvFile(`email,name,course\n${rows.join('\n')}`), courses);

    expect(result).toEqual({ success: false, code: 'too_many_students' });
  });
});
