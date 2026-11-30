import { sql } from 'drizzle-orm';

import { db } from '@db/drizzle';

/**
 * Gives each cohort link of an organization its own enrollment group and moves the cohort's students from the
 * course's Direct group into it, the shape the dashboard and API read. A student on two cohorts of one course also
 * gets an enrollment in the second cohort's group. Staff stay Direct and also join each link group.
 * Seeds insert cohorts the old way (roster plus Direct enrollment), so they call this after enrolling students.
 */
export async function assignCohortEnrollmentGroups(organizationId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      with link as (
        select cc.id as link_id, gen_random_uuid() as group_id, coalesce(ch.name, 'Cohort') as name
        from cohort_course cc
        join cohort ch on ch.id = cc.cohort_id
        where cc.group_id is null and ch.organization_id = ${organizationId}
      ), created as (
        insert into "group" (id, name, description, organization_id)
        select group_id, name, 'Cohort enrollment group', ${organizationId} from link
        returning id
      )
      update cohort_course cc set group_id = link.group_id
      from link where cc.id = link.link_id
    `);

    await tx.execute(sql`
      with candidate as (
        select distinct on (gm.id) gm.id as groupmember_id, cc.group_id as link_group_id
        from groupmember gm
        join course c on c.group_id = gm.group_id
        join cohort_course cc on cc.course_id = c.id and cc.group_id is not null
        join cohort ch on ch.id = cc.cohort_id and ch.organization_id = ${organizationId}
        join cohort_member cm on cm.cohort_id = cc.cohort_id and cm.profile_id = gm.profile_id and cm.role_id = 3
        where gm.role_id = 3
        order by gm.id, cc.added_at, cc.id
      )
      update groupmember gm set group_id = candidate.link_group_id
      from candidate where gm.id = candidate.groupmember_id
    `);

    await tx.execute(sql`
      insert into groupmember (group_id, role_id, profile_id, email)
      select cc.group_id, 3, cm.profile_id, cm.email
      from cohort_course cc
      join cohort ch on ch.id = cc.cohort_id and ch.organization_id = ${organizationId}
      join cohort_member cm on cm.cohort_id = cc.cohort_id and cm.role_id = 3 and cm.profile_id is not null
      where cc.group_id is not null
        and exists (
          select 1 from groupmember moved
          join cohort_course other on other.group_id = moved.group_id and other.course_id = cc.course_id
          where moved.profile_id = cm.profile_id
        )
      on conflict do nothing
    `);

    await tx.execute(sql`
      insert into groupmember (group_id, role_id, profile_id, email)
      select cc.group_id, cm.role_id, cm.profile_id, cm.email
      from cohort_course cc
      join cohort ch on ch.id = cc.cohort_id and ch.organization_id = ${organizationId}
      join cohort_member cm on cm.cohort_id = cc.cohort_id and cm.role_id in (1, 2) and cm.profile_id is not null
      where cc.group_id is not null
      on conflict do nothing
    `);
  });
}
