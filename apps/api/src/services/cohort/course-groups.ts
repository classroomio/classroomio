import { createCohortCourseGroup, getCohortById, listCohortCourseLinks } from '@cio/db/queries/cohort';
import { db, type DbOrTxClient } from '@cio/db/drizzle';

export type CohortCourseGroup = {
  courseId: string;
  groupId: string;
  directGroupId: string | null;
};

/** Cohort staff teach the course itself, so they join its Direct group as well as each cohort link group. */
export function staffGroupIds(courseGroups: CohortCourseGroup[]): string[] {
  return courseGroups.flatMap((courseGroup) =>
    courseGroup.directGroupId ? [courseGroup.groupId, courseGroup.directGroupId] : [courseGroup.groupId]
  );
}

/**
 * The enrollment group of each of the cohort's course links. A link made before links owned a group gets one here,
 * so its cohort's learners stop landing in the course's Direct group.
 */
export async function listCohortCourseGroups(
  cohortId: string,
  dbClient: DbOrTxClient = db
): Promise<CohortCourseGroup[]> {
  const cohort = await getCohortById(cohortId);
  const links = await listCohortCourseLinks(cohortId, dbClient);
  const groups: CohortCourseGroup[] = [];

  for (const link of links) {
    const groupId =
      link.groupId ??
      (await createCohortCourseGroup(
        { id: link.id, organizationId: link.organizationId, name: cohort?.name ?? 'Cohort' },
        dbClient
      ));
    groups.push({ courseId: link.courseId, groupId, directGroupId: link.directGroupId });
  }

  return groups;
}
