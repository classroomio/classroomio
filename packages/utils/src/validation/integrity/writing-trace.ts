import * as z from 'zod';

export const WRITING_TRACE_MAX_PASTES = 200;
export const WRITING_TRACE_MAX_TIMELINE_POINTS = 240;
export const WRITING_TRACE_MAX_PASTE_TEXT_LENGTH = 20_000;
export const WRITING_TRACE_MAX_TRACES = 50;

const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1_000;
const MAX_CHARS = 1_000_000;

const duration = z.number().int().min(0).max(MAX_DURATION_MS);
const chars = z.number().int().min(0).max(MAX_CHARS);

/**
 * Aggregate facts about how one answer was written. No keystrokes and no text.
 */
export const ZWritingTraceSummary = z.object({
  activeMs: duration,
  elapsedMs: duration,
  typedChars: chars,
  pastedChars: chars,
  deletedChars: chars,
  pasteCount: z.number().int().min(0).max(10_000),
  largestPasteChars: chars,
  focusLossCount: z.number().int().min(0).max(10_000),
  focusAwayMs: duration,
  revisionCount: z.number().int().min(0).max(100_000),
  sessionCount: z.number().int().min(0).max(1_000),
  finalChars: chars
});
export type TWritingTraceSummary = z.infer<typeof ZWritingTraceSummary>;

export const ZWritingTracePoint = z.object({
  atMs: duration,
  chars
});
export type TWritingTracePoint = z.infer<typeof ZWritingTracePoint>;

/**
 * A paste as the editor saw it. `text` is used once to locate the paste in the submitted answer and is
 * never stored.
 */
export const ZWritingTracePasteInput = z.object({
  atMs: duration,
  chars: z.number().int().min(1).max(MAX_CHARS),
  text: z.string().max(WRITING_TRACE_MAX_PASTE_TEXT_LENGTH)
});
export type TWritingTracePasteInput = z.infer<typeof ZWritingTracePasteInput>;

export const ZWritingTraceInput = z.object({
  questionId: z.number().int(),
  summary: ZWritingTraceSummary,
  pastes: z.array(ZWritingTracePasteInput).max(WRITING_TRACE_MAX_PASTES),
  timeline: z.array(ZWritingTracePoint).max(WRITING_TRACE_MAX_TIMELINE_POINTS)
});
export type TWritingTraceInput = z.infer<typeof ZWritingTraceInput>;

/**
 * A stored paste: when it happened, its length, and where its text still sits in the submitted answer
 * (`null` when it was edited away).
 */
export type TWritingTraceStoredPaste = {
  atMs: number;
  chars: number;
  start: number | null;
  end: number | null;
};
