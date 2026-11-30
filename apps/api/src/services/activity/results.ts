import { ROLE } from '@cio/utils/constants';
import { getCourseMembers } from '@cio/db/queries/course/people';

/**
 * Profile ids of the course's enrolled students, the learners a results table covers.
 */
export async function getCourseStudentProfileIds(courseId: string): Promise<string[]> {
  const members = await getCourseMembers(courseId);

  return members
    .filter((member) => member.roleId === ROLE.STUDENT && member.profileId)
    .map((member) => member.profileId as string);
}
