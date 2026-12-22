import { KB_ASK_QUESTION_MAX_LENGTH } from '@cio/utils/validation/kb';

const KB_ASK_QUESTION_MIN_LENGTH = 2;
const QUESTION_OPENERS = /^(how|what|when|where|why|who|which|can|could|do|does|did|is|are|should|will|would)\b/;

/** Whether palette input fits the length Ask accepts. */
export function canAskKb(query: string): boolean {
  const length = query.trim().length;

  return length >= KB_ASK_QUESTION_MIN_LENGTH && length <= KB_ASK_QUESTION_MAX_LENGTH;
}

/**
 * Whether palette input reads as a question Ask accepts: ends with "?", opens with a question word, or has three or
 * more words.
 */
export function isKbAskQuestion(query: string): boolean {
  if (!canAskKb(query)) return false;

  const normalized = query.trim().toLowerCase();

  return normalized.endsWith('?') || QUESTION_OPENERS.test(normalized) || normalized.split(/\s+/).length >= 3;
}

export type KbAskAnswerPart = { kind: 'text'; text: string } | { kind: 'cite'; number: number };

/** Splits an answer into text and its [n] citation markers, keeping only numbers that match a source. */
export function splitKbAskAnswer(answer: string, sourceCount: number): KbAskAnswerPart[] {
  const parts: KbAskAnswerPart[] = [];
  let cursor = 0;

  for (const match of answer.matchAll(/\[(\d+)\]/g)) {
    const number = Number(match[1]);
    const index = match.index ?? 0;

    if (number < 1 || number > sourceCount) continue;

    if (index > cursor) parts.push({ kind: 'text', text: answer.slice(cursor, index) });
    parts.push({ kind: 'cite', number });
    cursor = index + match[0].length;
  }

  if (cursor < answer.length) parts.push({ kind: 'text', text: answer.slice(cursor) });

  return parts;
}
