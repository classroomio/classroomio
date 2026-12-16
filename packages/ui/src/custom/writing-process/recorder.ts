import {
  WRITING_TRACE_MAX_PASTES,
  WRITING_TRACE_MAX_PASTE_TEXT_LENGTH,
  WRITING_TRACE_MAX_TIMELINE_POINTS,
  type TWritingTraceInput,
  type TWritingTracePoint
} from '@cio/utils/validation/integrity';
import type { ExerciseQuestionWritingRecorder } from '@cio/question-types';

export const ACTIVE_GAP_MS = 30_000;
export const SESSION_GAP_MS = 10 * 60_000;
export const REVISION_GAP_MS = 2_000;
export const PASTE_CONFIRM_MS = 1_000;

const RAW_TIMELINE_LIMIT = 2_000;
const EDITOR_SELECTOR = '[contenteditable="true"]';

export type WritingProcessRecording = Omit<TWritingTraceInput, 'questionId'>;

type RecordedPaste = { at: number; chars: number; text: string };

/**
 * Keeps evenly spaced points of `points`, always the first and the last, so at most `maxPoints` remain.
 */
export function downsampleTimeline(points: TWritingTracePoint[], maxPoints: number): TWritingTracePoint[] {
  if (points.length <= maxPoints) return points;
  if (maxPoints < 2) return points.slice(-maxPoints);

  const step = (points.length - 1) / (maxPoints - 1);

  return Array.from({ length: maxPoints }, (_, index) => points[Math.round(index * step)]);
}

/**
 * Records how one essay answer is written: typed, pasted and deleted character counts, active time,
 * sessions, time away from the page, revision bursts and a character-count timeline. It keeps no
 * keystrokes; paste text stays in memory only until `finish` hands it over with the submission.
 */
export class WritingProcessRecorder implements ExerciseQuestionWritingRecorder {
  private readonly now: () => number;
  private startedAt: number | null = null;
  private lastActivityAt: number | null = null;
  private lastDeletionAt: number | null = null;
  private lastChangeWasDeletion = false;
  private awaySince: number | null = null;
  private pendingPaste: { text: string; at: number } | null = null;
  private characterCount = 0;
  private activeMs = 0;
  private sessionCount = 0;
  private typedChars = 0;
  private pastedChars = 0;
  private deletedChars = 0;
  private revisionCount = 0;
  private focusLossCount = 0;
  private focusAwayMs = 0;
  private pastes: RecordedPaste[] = [];
  private timeline: TWritingTracePoint[] = [];

  constructor(options: { now?: () => number } = {}) {
    this.now = options.now ?? (() => Date.now());
  }

  get hasActivity(): boolean {
    return this.startedAt !== null;
  }

  markActivity(at = this.now()) {
    if (this.startedAt === null) {
      this.startedAt = at;
      this.sessionCount = 1;
      this.timeline.push({ atMs: 0, chars: this.characterCount });
    } else if (this.lastActivityAt !== null) {
      const gap = Math.max(0, at - this.lastActivityAt);
      if (gap <= ACTIVE_GAP_MS) this.activeMs += gap;
      if (gap > SESSION_GAP_MS) this.sessionCount += 1;
    }

    this.lastActivityAt = Math.max(at, this.lastActivityAt ?? at);
  }

  recordPaste(text: string, at = this.now()) {
    if (!text) return;

    this.pendingPaste = { text, at };
  }

  recordCharacterCount(characterCount: number, at = this.now()) {
    const delta = characterCount - this.characterCount;
    if (delta === 0) return;

    const paste = this.takeConfirmedPaste(at);
    this.markActivity(at);
    this.characterCount = characterCount;

    if (paste && delta > 0) {
      this.addPaste(paste, delta);
    } else if (delta > 0) {
      this.typedChars += delta;
      this.lastChangeWasDeletion = false;
    } else {
      this.addDeletion(-delta, at);
    }

    this.addTimelinePoint(at, characterCount);
  }

  recordFocusLoss(at = this.now()) {
    if (this.startedAt === null || this.awaySince !== null) return;

    this.awaySince = at;
    this.focusLossCount += 1;
  }

  recordFocusReturn(at = this.now()) {
    if (this.awaySince === null) return;

    this.focusAwayMs += Math.max(0, at - this.awaySince);
    this.awaySince = null;
  }

  attach(element: HTMLElement, characterCount: number): () => void {
    this.characterCount = characterCount;
    this.pendingPaste = null;

    const ownerDocument = element.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;

    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target instanceof Node ? event.target : null;
      const targetElement = target instanceof Element ? target : (target?.parentElement ?? null);
      if (!targetElement?.closest(EDITOR_SELECTOR)) return;

      this.recordPaste(event.clipboardData?.getData('text/plain') ?? '');
    };
    const handleKeydown = () => this.markActivity();
    const handleWindowBlur = () => this.recordFocusLoss();
    const handleWindowFocus = () => this.recordFocusReturn();
    const handleVisibilityChange = () => {
      if (ownerDocument.visibilityState === 'hidden') {
        this.recordFocusLoss();
        return;
      }

      this.recordFocusReturn();
    };

    ownerDocument.addEventListener('paste', handlePaste, true);
    element.addEventListener('keydown', handleKeydown);
    ownerWindow?.addEventListener('blur', handleWindowBlur);
    ownerWindow?.addEventListener('focus', handleWindowFocus);
    ownerDocument.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      ownerDocument.removeEventListener('paste', handlePaste, true);
      element.removeEventListener('keydown', handleKeydown);
      ownerWindow?.removeEventListener('blur', handleWindowBlur);
      ownerWindow?.removeEventListener('focus', handleWindowFocus);
      ownerDocument.removeEventListener('visibilitychange', handleVisibilityChange);
      this.recordFocusReturn();
    };
  }

  /**
   * The recording so far, or null when the student never wrote in this answer.
   */
  finish(at = this.now()): WritingProcessRecording | null {
    if (this.startedAt === null) return null;

    const awayMs = this.awaySince === null ? 0 : Math.max(0, at - this.awaySince);
    const elapsedMs = Math.max(0, at - this.startedAt);
    const finalPoint = { atMs: elapsedMs, chars: this.characterCount };
    const lastPoint = this.timeline[this.timeline.length - 1];
    const points = lastPoint && lastPoint.atMs === elapsedMs ? this.timeline : [...this.timeline, finalPoint];
    const startedAt = this.startedAt;

    return {
      summary: {
        activeMs: Math.min(this.activeMs, elapsedMs),
        elapsedMs,
        typedChars: this.typedChars,
        pastedChars: this.pastedChars,
        deletedChars: this.deletedChars,
        pasteCount: this.pastes.length,
        largestPasteChars: this.pastes.reduce((largest, paste) => Math.max(largest, paste.chars), 0),
        focusLossCount: this.focusLossCount,
        focusAwayMs: this.focusAwayMs + awayMs,
        revisionCount: this.revisionCount,
        sessionCount: this.sessionCount,
        finalChars: this.characterCount
      },
      pastes: this.pastes.slice(0, WRITING_TRACE_MAX_PASTES).map((paste) => ({
        atMs: Math.max(0, paste.at - startedAt),
        chars: paste.chars,
        text: paste.text.slice(0, WRITING_TRACE_MAX_PASTE_TEXT_LENGTH)
      })),
      timeline: downsampleTimeline(points, WRITING_TRACE_MAX_TIMELINE_POINTS)
    };
  }

  private takeConfirmedPaste(at: number) {
    const paste = this.pendingPaste;
    this.pendingPaste = null;
    if (!paste || at - paste.at > PASTE_CONFIRM_MS) return null;

    return paste;
  }

  private addPaste(paste: { text: string; at: number }, delta: number) {
    const chars = paste.text.length;

    this.pastes.push({ at: paste.at, chars, text: paste.text });
    this.pastedChars += chars;
    this.typedChars += Math.max(0, delta - chars);
    this.deletedChars += Math.max(0, chars - delta);
    this.lastChangeWasDeletion = false;
  }

  private addDeletion(chars: number, at: number) {
    const startsBurst =
      !this.lastChangeWasDeletion || this.lastDeletionAt === null || at - this.lastDeletionAt > REVISION_GAP_MS;
    if (startsBurst) this.revisionCount += 1;

    this.deletedChars += chars;
    this.lastDeletionAt = at;
    this.lastChangeWasDeletion = true;
  }

  private addTimelinePoint(at: number, characterCount: number) {
    if (this.startedAt === null) return;

    this.timeline.push({ atMs: Math.max(0, at - this.startedAt), chars: characterCount });
    if (this.timeline.length <= RAW_TIMELINE_LIMIT) return;

    const last = this.timeline[this.timeline.length - 1];
    this.timeline = [...this.timeline.filter((_, index) => index % 2 === 0), last].filter(
      (point, index, all) => index === 0 || point !== all[index - 1]
    );
  }
}
