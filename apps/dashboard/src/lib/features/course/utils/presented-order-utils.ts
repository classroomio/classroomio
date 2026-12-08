export type OrderView = 'authored' | 'seen';

export interface PresentedOrder {
  questions: number[];
  options?: Record<string, number[]>;
}

type OrderableQuestion = { id: string | number; options?: Array<{ id: string | number }> };

export function getPresentedOrder(submission: unknown): PresentedOrder | null {
  if (!submission || typeof submission !== 'object') return null;

  const order = (submission as { presentedOrder?: unknown }).presentedOrder;
  if (!order || typeof order !== 'object') return null;

  const { questions, options } = order as { questions?: unknown; options?: unknown };
  if (!Array.isArray(questions) || questions.length === 0) return null;

  return {
    questions: questions.map(Number),
    options: options && typeof options === 'object' ? (options as Record<string, number[]>) : undefined
  };
}

function rankOf(ids: Array<string | number>) {
  return new Map(ids.map((id, index) => [String(id), index]));
}

function sortByRank<T extends { id: string | number }>(items: T[], ranks: Map<string, number>): T[] {
  const authoredIndex = new Map(items.map((item, index) => [String(item.id), index]));

  return [...items].sort((left, right) => {
    const leftRank = ranks.get(String(left.id)) ?? ranks.size + (authoredIndex.get(String(left.id)) ?? 0);
    const rightRank = ranks.get(String(right.id)) ?? ranks.size + (authoredIndex.get(String(right.id)) ?? 0);

    return leftRank - rightRank;
  });
}

/**
 * Arranges questions, and their options when recorded, the way the student saw them.
 * Anything missing from the record (added after the submission) follows in authored order.
 */
export function applyPresentedOrder<T extends OrderableQuestion>(questions: T[], order: PresentedOrder | null): T[] {
  if (!order) return questions;

  return sortByRank(questions, rankOf(order.questions)).map((question) => {
    const optionIds = order.options?.[String(question.id)];
    if (!optionIds || !question.options) return question;

    return { ...question, options: sortByRank(question.options, rankOf(optionIds)) };
  });
}

/** Maps each question id to the 1-based position the student saw it in. */
export function getSeenPositions(questions: OrderableQuestion[], order: PresentedOrder | null): Record<string, number> {
  if (!order) return {};

  const positions: Record<string, number> = {};
  sortByRank(questions, rankOf(order.questions)).forEach((question, index) => {
    positions[String(question.id)] = index + 1;
  });

  return positions;
}
