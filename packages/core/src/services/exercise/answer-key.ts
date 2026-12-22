import { extractExerciseAnswerKey, type ExerciseAnswerKey } from '@cio/question-types';
import { getExerciseWithRelationsOptimized } from '@cio/db/queries/exercise';

type ExerciseQuestionRow = Awaited<ReturnType<typeof getExerciseWithRelationsOptimized>>['questions'][number];

/** The answer key of question rows already read with `getExerciseWithRelationsOptimized`. */
export function getAnswerKeyFromQuestionRows(
  questions: readonly ExerciseQuestionRow[],
  questionIds?: ReadonlySet<number>
): ExerciseAnswerKey {
  const scopedQuestions = questionIds
    ? questions.filter((question) => questionIds.has(Number(question.id)))
    : questions;

  return extractExerciseAnswerKey(
    scopedQuestions.map((question) => ({
      id: question.id,
      order: question.order,
      questionTypeId: question.questionTypeId,
      settings: question.settings as Record<string, unknown> | null,
      options: question.options
    }))
  );
}

/**
 * The answer key of an exercise, for returning to a student together with their own submissions. When
 * `questionIds` is given, only those questions are included.
 */
export async function getExerciseAnswerKey(
  exerciseId: string,
  questionIds?: ReadonlySet<number>
): Promise<ExerciseAnswerKey> {
  const { questions } = await getExerciseWithRelationsOptimized(exerciseId);

  return getAnswerKeyFromQuestionRows(questions, questionIds);
}
