import { router } from 'expo-router';

/** Where the grading screens live: the Submissions tab, or a course's own stack (the only one admins have). */
export type SubmissionStack = { kind: 'tab' } | { kind: 'course'; courseId: string };

type OpenSubmissionOptions = { replace?: boolean; readOnly?: boolean };

/** Opens a submission for grading, or read-only with an Edit action when it was already graded. */
export function openSubmission(stack: SubmissionStack, submissionId: string, options: OpenSubmissionOptions = {}) {
  const navigate = options.replace ? router.replace : router.push;
  const view = options.readOnly ? '1' : undefined;
  if (stack.kind === 'course') {
    navigate({
      pathname: '/courses/[courseId]/submission/[submissionId]',
      params: { courseId: stack.courseId, submissionId, view }
    });
    return;
  }

  navigate({ pathname: '/submissions/[submissionId]', params: { submissionId, view } });
}

export function openExercise(stack: SubmissionStack, exerciseId: string) {
  if (stack.kind === 'course') {
    router.push({
      pathname: '/courses/[courseId]/exercise/[exerciseId]',
      params: { courseId: stack.courseId, exerciseId }
    });
    return;
  }

  router.push({ pathname: '/submissions/exercise/[exerciseId]', params: { exerciseId } });
}

export function openLearner(stack: SubmissionStack, courseId: string, profileId: string) {
  if (stack.kind === 'course') {
    router.push({ pathname: '/courses/[courseId]/learner/[profileId]', params: { courseId, profileId } });
    return;
  }

  router.push({ pathname: '/submissions/learner/[profileId]', params: { courseId, profileId } });
}
