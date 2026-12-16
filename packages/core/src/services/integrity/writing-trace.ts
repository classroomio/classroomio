import type { AnswerData } from '@cio/question-types';
import {
  INTEGRITY_ENGINE_MAX_TEXT_LENGTH,
  WRITING_TRACE_MAX_TIMELINE_POINTS,
  type TWritingTraceInput,
  type TWritingTracePasteInput,
  type TWritingTracePoint,
  type TWritingTraceStoredPaste
} from '@cio/utils/validation/integrity';

import { htmlToIntegrityText } from './answer-text';

const EDGE_PROBE_LENGTH = 60;
const MIN_EDGE_PROBE_PASTE_LENGTH = EDGE_PROBE_LENGTH * 2;
const MAX_EDGE_SPREAD = 1.5;

type TFoldedText = { folded: string; offsets: number[] };

function foldText(text: string): TFoldedText {
  const offsets: number[] = [];
  let folded = '';
  let previousWasSpace = true;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const isSpace = /\s/.test(character);
    if (isSpace && previousWasSpace) continue;

    folded += isSpace ? ' ' : character.toLowerCase();
    offsets.push(index);
    previousWasSpace = isSpace;
  }

  if (folded.endsWith(' ')) {
    folded = folded.slice(0, -1);
    offsets.pop();
  }

  return { folded, offsets };
}

function overlapsUsed(start: number, end: number, used: Array<[number, number]>): boolean {
  return used.some(([usedStart, usedEnd]) => start < usedEnd && usedStart < end);
}

function findFree(haystack: string, needle: string, used: Array<[number, number]>, from = 0): number {
  let position = haystack.indexOf(needle, from);

  while (position !== -1 && overlapsUsed(position, position + needle.length, used)) {
    position = haystack.indexOf(needle, position + 1);
  }

  return position;
}

function locateFolded(answer: string, paste: string, used: Array<[number, number]>): [number, number] | null {
  const whole = findFree(answer, paste, used);
  if (whole !== -1) return [whole, whole + paste.length];

  if (paste.length < MIN_EDGE_PROBE_PASTE_LENGTH) return null;

  const head = paste.slice(0, EDGE_PROBE_LENGTH);
  const tail = paste.slice(-EDGE_PROBE_LENGTH);
  const headAt = findFree(answer, head, used);
  if (headAt === -1) return null;

  const tailAt = answer.indexOf(tail, headAt + head.length);
  if (tailAt === -1) return null;

  const end = tailAt + tail.length;
  if (end - headAt > paste.length * MAX_EDGE_SPREAD || overlapsUsed(headAt, end, used)) return null;

  return [headAt, end];
}

/**
 * Finds where each paste still sits in the answer text, ignoring case and whitespace differences. A paste
 * that was edited beyond recognition, or deleted, gets `null` offsets. Offsets index `answerText`.
 */
export function locateWritingTracePastes(
  answerText: string,
  pastes: TWritingTracePasteInput[]
): TWritingTraceStoredPaste[] {
  const answer = foldText(answerText);
  const used: Array<[number, number]> = [];

  return pastes.map((paste) => {
    const pasteFolded = foldText(paste.text).folded;
    const found = pasteFolded.length > 0 ? locateFolded(answer.folded, pasteFolded, used) : null;
    if (!found) return { atMs: paste.atMs, chars: paste.chars, start: null, end: null };

    used.push(found);
    const start = answer.offsets[found[0]];
    const end = answer.offsets[found[1] - 1] + 1;

    return { atMs: paste.atMs, chars: paste.chars, start, end };
  });
}

function normalizeTimeline(points: TWritingTracePoint[]): TWritingTracePoint[] {
  return [...points].sort((left, right) => left.atMs - right.atMs).slice(0, WRITING_TRACE_MAX_TIMELINE_POINTS);
}

export type TPreparedWritingTrace = Pick<TWritingTraceInput, 'questionId' | 'summary' | 'timeline'> & {
  pasteSpans: TWritingTraceStoredPaste[];
};

/**
 * Turns a trace the editor sent into what is stored: pastes located in the essay's checked text (the same
 * text Originality checks) and the paste text dropped. Returns null unless the answer is an essay.
 */
export function prepareWritingTrace(
  trace: TWritingTraceInput,
  answerData: AnswerData | null
): TPreparedWritingTrace | null {
  if (answerData?.type !== 'TEXTAREA') return null;

  const answerText = htmlToIntegrityText(answerData.text ?? '').slice(0, INTEGRITY_ENGINE_MAX_TEXT_LENGTH);
  const sortedPastes = [...trace.pastes].sort((left, right) => left.atMs - right.atMs);
  const pasteSpans = locateWritingTracePastes(answerText, sortedPastes);

  return {
    questionId: trace.questionId,
    summary: trace.summary,
    timeline: normalizeTimeline(trace.timeline),
    pasteSpans
  };
}
