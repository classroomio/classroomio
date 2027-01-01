import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

import * as schema from '@db/schema';
import { ROLE } from '@cio/utils/constants';

/** The course row being checked: its id, its group id and the group's organization id. */
export type CourseTeamAccessRefs = {
  courseId: SQLWrapper;
  groupId: SQLWrapper;
  organizationId: SQLWrapper;
};

/**
 * True when the profile is an `ACTIVE` ADMIN of the course's organization, or an ADMIN/TUTOR of the course group
 * with `ACTIVE` membership in that organization. A group without an organization needs no membership.
 */
export function courseTeamMemberOrOrgAdminCondition(refs: CourseTeamAccessRefs, profileId: string | SQLWrapper): SQL {
  return sql`(
    EXISTS (
      SELECT 1 FROM ${schema.organizationmember} org_admin
      WHERE org_admin.organization_id = ${refs.organizationId}
        AND org_admin.profile_id = ${profileId}
        AND org_admin.role_id = ${ROLE.ADMIN}
        AND org_admin.status = 'ACTIVE'
    )
    OR (
      EXISTS (
        SELECT 1 FROM ${schema.groupmember} course_team
        WHERE course_team.group_id = ${refs.groupId}
          AND course_team.profile_id = ${profileId}
          AND course_team.role_id IN (${ROLE.ADMIN}, ${ROLE.TUTOR})
      )
      AND (
        ${refs.organizationId} IS NULL
        OR EXISTS (
          SELECT 1 FROM ${schema.organizationmember} org_member
          WHERE org_member.organization_id = ${refs.organizationId}
            AND org_member.profile_id = ${profileId}
            AND org_member.status = 'ACTIVE'
        )
      )
    )
  )`;
}

/**
 * True when the profile is an `ACTIVE` org TUTOR and an ADMIN/TUTOR of a cohort in the same organization that
 * includes the course.
 */
export function activeOrgTutorOfCourseCohortCondition(refs: CourseTeamAccessRefs, profileId: string | SQLWrapper): SQL {
  return sql`EXISTS (
    SELECT 1
    FROM ${schema.organizationmember} org_tutor
    JOIN ${schema.cohort} tutor_cohort ON tutor_cohort.organization_id = org_tutor.organization_id
    JOIN ${schema.cohortCourse} cohort_course ON cohort_course.cohort_id = tutor_cohort.id
      AND cohort_course.course_id = ${refs.courseId}
    JOIN ${schema.cohortMember} cohort_team ON cohort_team.cohort_id = tutor_cohort.id
      AND cohort_team.profile_id = ${profileId}
      AND cohort_team.role_id IN (${ROLE.ADMIN}, ${ROLE.TUTOR})
    WHERE org_tutor.organization_id = ${refs.organizationId}
      AND org_tutor.profile_id = ${profileId}
      AND org_tutor.role_id = ${ROLE.TUTOR}
      AND org_tutor.status = 'ACTIVE'
  )`;
}

/** The course-team access rule: either condition above. */
export function courseTeamAccessCondition(refs: CourseTeamAccessRefs, profileId: string | SQLWrapper): SQL {
  return sql`(${courseTeamMemberOrOrgAdminCondition(refs, profileId)} OR ${activeOrgTutorOfCourseCohortCondition(refs, profileId)})`;
}
