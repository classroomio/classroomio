import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { ROLE } from '@cio/utils/constants';
import * as schema from '@db/schema';

/**
 * Whether the profile holds an unrevoked enrollment grant for the course, of any
 * source, or is a course member (`groupmemberId` not null) with no grant history.
 * Enrollments made before the grant ledger only have a `groupmember` row until the
 * backfill runs, so they keep access; once any grant exists, only an unrevoked one counts.
 */
export function courseGrantIsLiveSql(params: {
  courseId: SQLWrapper | string;
  profileId: string;
  groupmemberId: SQLWrapper;
}): SQL<boolean> {
  const { courseId, profileId, groupmemberId } = params;

  return sql<boolean>`(EXISTS (
    SELECT 1 FROM ${schema.courseEnrollmentGrant} live_grant
    WHERE live_grant.course_id = ${courseId}
      AND live_grant.profile_id = ${profileId}
      AND live_grant.revoked_at IS NULL
  ) OR (
    ${groupmemberId} IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM ${schema.courseEnrollmentGrant} any_grant
      WHERE any_grant.course_id = ${courseId}
        AND any_grant.profile_id = ${profileId}
    )
  ))`;
}

/**
 * Whether an enrollment grant opens its course to the learner as far as
 * publishing goes. A grant from a learning path opens the course only while
 * that path is published, the way an unpublished course does not open for its
 * students; every other source always does. Pass the grant's table alias.
 */
export function grantOpensCourseSql(grant: SQL): SQL<boolean> {
  return sql<boolean>`(${grant}.source <> 'LEARNING_PATH' OR ${grant}.learning_path_id IS NULL OR EXISTS (
    SELECT 1 FROM ${schema.learningPath} grant_path
    WHERE grant_path.id = ${grant}.learning_path_id
      AND grant_path.is_published
  ))`;
}

/**
 * Whether the profile is an active admin of the organization that owns the course.
 */
function isActiveOrgAdminOfCourseSql(courseId: SQLWrapper | string, profileId: string): SQL<boolean> {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM ${schema.course} admin_course
    JOIN ${schema.group} admin_group ON admin_group.id = admin_course.group_id
    JOIN ${schema.organizationmember} admin_member ON admin_member.organization_id = admin_group.organization_id
    WHERE admin_course.id = ${courseId}
      AND admin_member.profile_id = ${profileId}
      AND admin_member.role_id = ${ROLE.ADMIN}
      AND admin_member.status = 'ACTIVE'
  )`;
}

/**
 * `courseGrantIsLiveSql` limited to grants that open the course
 * (`grantOpensCourseSql`): a course the learner reaches only through
 * unpublished learning paths does not count, unless the profile is an active
 * admin of the course's organization.
 */
export function courseGrantOpensSql(params: {
  courseId: SQLWrapper | string;
  profileId: string;
  groupmemberId: SQLWrapper;
}): SQL<boolean> {
  const { courseId, profileId, groupmemberId } = params;
  const grantOpensCourse = grantOpensCourseSql(sql`live_grant`);
  const isActiveOrgAdmin = isActiveOrgAdminOfCourseSql(courseId, profileId);

  return sql<boolean>`(EXISTS (
    SELECT 1 FROM ${schema.courseEnrollmentGrant} live_grant
    WHERE live_grant.course_id = ${courseId}
      AND live_grant.profile_id = ${profileId}
      AND live_grant.revoked_at IS NULL
      AND (${grantOpensCourse} OR ${isActiveOrgAdmin})
  ) OR (
    ${groupmemberId} IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM ${schema.courseEnrollmentGrant} any_grant
      WHERE any_grant.course_id = ${courseId}
        AND any_grant.profile_id = ${profileId}
    )
  ))`;
}

/**
 * Whether the course page opens for the profile as far as publishing goes: the
 * course is published, or the profile is on its team (group ADMIN or TUTOR).
 * Pass the alias a raw query uses; defaults to the table name.
 */
export function courseOpensForMemberSql(profileId: string, course: SQL = sql`${schema.course}`): SQL<boolean> {
  return sql<boolean>`(${course}.is_published OR EXISTS (
    SELECT 1 FROM ${schema.groupmember} team_member
    WHERE team_member.group_id = ${course}.group_id
      AND team_member.profile_id = ${profileId}
      AND team_member.role_id IN (${ROLE.ADMIN}, ${ROLE.TUTOR})
  ))`;
}
