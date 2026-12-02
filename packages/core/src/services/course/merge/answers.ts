import { listMergeAnswers, updateMergeRows, type TMergeChange } from '@cio/db/queries/course';
import type { DbOrTxClient } from '@cio/db/drizzle';

type TChoiceAnswer = { type?: unknown; optionId?: unknown; optionIds?: unknown };

function remapAnswerData(data: unknown, optionMap: Map<string, string>): Record<string, unknown> | null {
  if (!data || typeof data !== 'object') return null;

  const answer = data as TChoiceAnswer & Record<string, unknown>;
  if (answer.type === 'RADIO' && answer.optionId !== undefined) {
    const next = optionMap.get(String(answer.optionId));
    return next ? { ...answer, optionId: Number(next) } : null;
  }
  if (answer.type === 'CHECKBOX' && Array.isArray(answer.optionIds)) {
    const ids = answer.optionIds.map((id) => optionMap.get(String(id)));
    if (ids.every((id) => id === undefined)) return null;

    return { ...answer, optionIds: answer.optionIds.map((id, index) => Number(ids[index] ?? id)) };
  }

  return null;
}

/**
 * Points choice answers (radio and checkbox) of these members at the options of the question they now answer.
 * `questionIds` are the questions the answers point at before the move. Returns the change log entries.
 */
export async function remapAnswerOptions(
  questionIds: string[],
  memberIds: string[],
  optionMap: Map<string, string>,
  optionValueMap: Map<string, string>,
  tx: DbOrTxClient
): Promise<TMergeChange[]> {
  if (optionMap.size === 0 && optionValueMap.size === 0) return [];

  const answers = await listMergeAnswers(questionIds, memberIds, tx);
  const changes: TMergeChange[] = [];
  for (const answer of answers) {
    const values: Record<string, Record<string, unknown> | string[]> = {};
    const answerData = remapAnswerData(answer.answer_data, optionMap);
    if (answerData) values.answer_data = answerData;
    if (answer.answers?.some((value) => optionValueMap.has(value))) {
      values.answers = answer.answers.map((value) => optionValueMap.get(value) ?? value);
    }
    if (Object.keys(values).length === 0) continue;

    changes.push(...(await updateMergeRows({ table: 'question_answer', rowIds: [answer.id], values }, tx)));
  }

  return changes;
}
