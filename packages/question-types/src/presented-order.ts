import { QUESTION_TYPE_KEY } from './question-type-keys';
import { QUESTION_TYPE_ID_TO_KEY } from './question-type-registry';

/** The order a student saw: question ids in display order, and option ids per question whose options moved. */
export type PresentedOrder = {
  questions: number[];
  options: Record<string, number[]>;
};

type OrderableOption = { id?: number | string | null };

type OrderableQuestion = {
  id?: number | string | null;
  order?: number | null;
  options?: OrderableOption[] | null;
};

type TypedOrderableQuestion = OrderableQuestion & { questionTypeId?: number | null };

const OPTION_SHUFFLE_TYPE_KEYS = new Set<string>([QUESTION_TYPE_KEY.RADIO, QUESTION_TYPE_KEY.CHECKBOX]);

/** True for question types whose answer options may be shown in a shuffled order. */
export function isOptionShuffleQuestionType(questionTypeId: number | null | undefined): boolean {
  if (questionTypeId == null) return false;

  return OPTION_SHUFFLE_TYPE_KEYS.has(QUESTION_TYPE_ID_TO_KEY[questionTypeId] ?? '');
}

function toId(value: unknown): number | null {
  const id = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;

  return Number.isInteger(id) ? id : null;
}

function toIdList(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;

  return value.map(toId).filter((id): id is number => id !== null);
}

/** Reads a stored or client-sent order. Returns null unless it has at least one question id. */
export function parsePresentedOrder(value: unknown): PresentedOrder | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const record = value as { questions?: unknown; options?: unknown };
  const questions = toIdList(record.questions);
  if (!questions || questions.length === 0) return null;

  const options: Record<string, number[]> = {};
  if (record.options && typeof record.options === 'object' && !Array.isArray(record.options)) {
    for (const [questionId, optionIds] of Object.entries(record.options)) {
      const ids = toIdList(optionIds);
      if (ids) options[questionId] = ids;
    }
  }

  return { questions, options };
}

/** Orders questions the way exercises are written: by `order`, then by id. */
export function compareWrittenQuestionOrder(left: OrderableQuestion, right: OrderableQuestion): number {
  const leftOrder = left.order ?? 0;
  const rightOrder = right.order ?? 0;
  if (leftOrder !== rightOrder) return leftOrder - rightOrder;

  return String(left.id).localeCompare(String(right.id), undefined, { numeric: true });
}

function keepKnownIds(recorded: readonly number[], known: readonly number[]) {
  const knownIds = new Set(known);
  const seen = new Set<number>();
  const ids: number[] = [];

  for (const id of recorded) {
    if (!knownIds.has(id) || seen.has(id)) continue;

    seen.add(id);
    ids.push(id);
  }

  const matchedCount = ids.length;
  for (const id of known) {
    if (!seen.has(id)) ids.push(id);
  }

  return { ids, matchedCount };
}

function knownIdsOf(items: readonly { id?: number | string | null }[] | null | undefined): number[] {
  return (items ?? []).map((item) => toId(item.id)).filter((id): id is number => id !== null);
}

/**
 * Checks a recorded order against the exercise: unknown and repeated ids are dropped, ids the record misses are
 * appended in written order, and option orders are kept only for single and multiple choice questions.
 * Returns null when the record matches none of the exercise's questions.
 */
export function normalizePresentedOrder(
  order: PresentedOrder | null | undefined,
  questions: readonly TypedOrderableQuestion[]
): PresentedOrder | null {
  if (!order) return null;

  const writtenQuestions = [...questions].sort(compareWrittenQuestionOrder);
  const questionOrder = keepKnownIds(order.questions, knownIdsOf(writtenQuestions));
  if (questionOrder.matchedCount === 0) return null;

  const options: Record<string, number[]> = {};
  for (const question of writtenQuestions) {
    const questionId = toId(question.id);
    const recordedOptionIds = questionId === null ? undefined : order.options[String(questionId)];
    if (!recordedOptionIds || !isOptionShuffleQuestionType(question.questionTypeId)) continue;

    const optionOrder = keepKnownIds(recordedOptionIds, knownIdsOf(question.options));
    if (optionOrder.ids.length > 0) options[String(questionId)] = optionOrder.ids;
  }

  return { questions: questionOrder.ids, options };
}

/**
 * The `order` values to give questions by displayed position: their own values ascending when every question has a
 * distinct one, otherwise 1 to n. Either way a later sort by `order` keeps the displayed arrangement.
 */
export function getSlotOrders(questions: readonly OrderableQuestion[]): number[] {
  const orders = questions.map((question) => question.order);
  const allNumbered = orders.every((value): value is number => typeof value === 'number');
  if (!allNumbered || new Set(orders).size !== orders.length) {
    return questions.map((_, index) => index + 1);
  }

  return [...orders].sort((left, right) => left - right);
}

function sortByRecordedRank<T extends { id?: number | string | null }>(
  items: readonly T[],
  recordedIds: number[]
): T[] {
  const rankById = new Map(recordedIds.map((id, index) => [id, index]));
  const fallbackRank = (index: number) => recordedIds.length + index;

  return items
    .map((item, index) => ({ item, rank: rankById.get(toId(item.id) ?? NaN) ?? fallbackRank(index) }))
    .sort((left, right) => left.rank - right.rank)
    .map(({ item }) => item);
}

/**
 * Arranges questions, and their options where recorded, in the order the student saw them. Questions missing from
 * the record follow in their current order. Each question takes the `order` value of the slot it lands in, so a
 * later sort by `order` keeps the arrangement.
 */
export function applyPresentedOrder<T extends OrderableQuestion>(
  questions: readonly T[],
  order: PresentedOrder | null | undefined
): T[] {
  if (!order) return [...questions];

  const slotOrders = getSlotOrders(questions);

  return sortByRecordedRank(questions, order.questions).map((question, index) => {
    const recordedOptionIds = order.options[String(toId(question.id))];
    const options =
      recordedOptionIds && question.options
        ? sortByRecordedRank(question.options, recordedOptionIds)
        : question.options;

    return { ...question, options, order: slotOrders[index] };
  });
}

/** Maps each question id to the 1-based position the student saw it in, among the given questions. */
export function getSeenPositions(
  questions: readonly OrderableQuestion[],
  order: PresentedOrder | null | undefined
): Record<string, number> {
  if (!order) return {};

  const positions: Record<string, number> = {};
  sortByRecordedRank(questions, order.questions).forEach((question, index) => {
    positions[String(question.id)] = index + 1;
  });

  return positions;
}
