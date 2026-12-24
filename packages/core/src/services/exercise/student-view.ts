import { presentExercise, type PresentedOrder } from '@cio/question-types';
import { getUserCourseRole } from '@cio/db/queries/group';
import { ROLE } from '@cio/utils/constants/roles';

import { getExercise } from './exercise';

export type ExerciseForViewer = Awaited<ReturnType<typeof getExercise>> & { presentedOrder: PresentedOrder | null };

type ExerciseViewerParams = {
  courseId: string;
  exerciseId: string;
  profileId?: string;
  viaAutomationKey: boolean;
};

/**
 * Reads an exercise for whoever opens it. An enrolled student signed in to the dashboard gets a freshly shuffled copy
 * without the answer key, plus the `presentedOrder` it was shuffled into (null when the exercise does not shuffle).
 * Tutors, admins, graders and automation keys get the written order and a null `presentedOrder`.
 */
export async function getExerciseForViewer({
  courseId,
  exerciseId,
  profileId,
  viaAutomationKey
}: ExerciseViewerParams): Promise<ExerciseForViewer> {
  const exercise = await getExercise(exerciseId, undefined, profileId);
  const courseRoleId = profileId && !viaAutomationKey ? await getUserCourseRole(courseId, profileId) : null;

  if (courseRoleId !== ROLE.STUDENT) {
    return { ...exercise, presentedOrder: null };
  }

  const { exercise: studentExercise, presentedOrder } = presentExercise(exercise, {
    randomizeQuestionOrder: exercise.randomizeQuestionOrder,
    randomizeOptionOrder: exercise.randomizeOptionOrder
  });

  return { ...studentExercise, presentedOrder };
}
