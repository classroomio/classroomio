import * as schema from '@db/schema';

import { and, eq, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import { courseOwnsGroupSql, enrollmentGroupOpenSql } from './cohort-course';

export type TProfileCourseEnrollment = {
  groupId: string;
  groupMemberId: string;
  roleId: number;
  cohortId: string | null;
  cohortCourseId: string | null;
  cohortName: string | null;
  isOpen: boolean;
  createdAt: string | null;
  lastActiveAt: string | null;
};

/** Every enrollment a profile holds on a course: Direct and one per cohort link they are in. */
export async function listProfileCourseEnrollments(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TProfileCourseEnrollment[]> {
  try {
    const rows = await dbClient
      .select({
        groupId: schema.groupmember.groupId,
        groupMemberId: schema.groupmember.id,
        roleId: schema.groupmember.roleId,
        cohortId: schema.cohortCourse.cohortId,
        cohortCourseId: schema.cohortCourse.id,
        cohortName: schema.cohort.name,
        isOpen: sql<boolean>`${enrollmentGroupOpenSql(schema.groupmember.groupId)}`,
        createdAt: schema.groupmember.createdAt,
        lastActiveAt: sql<string | null>`coalesce(
          (select max(${schema.lessonCompletion.updatedAt}) from ${schema.lessonCompletion}
            where ${schema.lessonCompletion.groupMemberId} = ${schema.groupmember.id}),
          ${schema.groupmember.createdAt}
        )`
      })
      .from(schema.groupmember)
      .innerJoin(schema.course, courseOwnsGroupSql(schema.groupmember.groupId))
      .leftJoin(schema.cohortCourse, eq(schema.cohortCourse.groupId, schema.groupmember.groupId))
      .leftJoin(schema.cohort, eq(schema.cohort.id, schema.cohortCourse.cohortId))
      .where(and(eq(schema.course.id, courseId), eq(schema.groupmember.profileId, profileId)));

    return rows.map((row) => ({ ...row, roleId: Number(row.roleId), isOpen: Boolean(row.isOpen) }));
  } catch (error) {
    console.error('listProfileCourseEnrollments error:', error);
    throw new Error(
      `Failed to list profile course enrollments: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}
