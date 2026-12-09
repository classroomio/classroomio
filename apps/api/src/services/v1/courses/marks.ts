import type { TPublicApiCourseMarksQuery, TPublicApiCourseParam } from '@cio/utils/validation/public-api';
import { getGradebook } from '@api/services/mark/gradebook';
import {
  assertAutomationActor,
  assertCourseBelongsToOrganization,
  assertCourseMemberOrOrgAdmin,
  paginateInMemory
} from '../shared';

/** Returns one gradebook row per student; a student actor gets only their own row. */
export async function getCourseMarksService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam,
  query: TPublicApiCourseMarksQuery
) {
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseMemberOrOrgAdmin(params.courseId, actorId);
  assertAutomationActor(actorId);

  const { students, exercises, gradedPointsByExerciseId } = await getGradebook(params.courseId, actorId, {
    cohortId: query.cohortId
  });

  const rows = students
    .map((student) => {
      const gradedPoints = gradedPointsByExerciseId[student.id] ?? {};
      const fullname = student.profile?.fullname ?? null;
      const email = student.profile?.email ?? student.email ?? null;
      const marks = exercises.map((exercise) => ({
        exerciseId: exercise.id,
        exerciseTitle: exercise.title,
        maxPoints: exercise.points,
        points: gradedPoints[exercise.id] ?? null
      }));

      return {
        memberId: student.id,
        profileId: student.profileId,
        fullname,
        email,
        marks
      };
    })
    .sort((a, b) => (a.fullname ?? '').localeCompare(b.fullname ?? '') || a.memberId.localeCompare(b.memberId));

  return paginateInMemory(rows, query);
}
