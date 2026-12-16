import { describe, expect, it } from 'vitest';

import {
  ACTIVE_GAP_MS,
  PASTE_CONFIRM_MS,
  SESSION_GAP_MS,
  WritingProcessRecorder,
  downsampleTimeline
} from '@cio/ui/custom/writing-process/recorder';
import { WritingTraceSession } from './writing-trace-session';

function createClock(start = 1_000_000) {
  let current = start;

  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms;
      return current;
    }
  };
}

describe('WritingProcessRecorder', () => {
  it('returns nothing when the student never wrote', () => {
    const recorder = new WritingProcessRecorder();

    expect(recorder.finish()).toBeNull();
  });

  it('separates typed, pasted and deleted characters', () => {
    const clock = createClock();
    const recorder = new WritingProcessRecorder({ now: clock.now });

    recorder.recordCharacterCount(5);
    clock.advance(1_000);
    recorder.recordCharacterCount(10);
    clock.advance(1_000);
    recorder.recordPaste('a pasted sentence');
    clock.advance(10);
    recorder.recordCharacterCount(27);
    clock.advance(1_000);
    recorder.recordCharacterCount(24);

    const recording = recorder.finish(clock.advance(1_000));

    expect(recording?.summary).toMatchObject({
      typedChars: 10,
      pastedChars: 17,
      deletedChars: 3,
      pasteCount: 1,
      largestPasteChars: 17,
      finalChars: 24,
      sessionCount: 1
    });
    expect(recording?.pastes).toEqual([{ atMs: 2_000, chars: 17, text: 'a pasted sentence' }]);
  });

  it('counts a paste only when the answer grows right after it', () => {
    const clock = createClock();
    const recorder = new WritingProcessRecorder({ now: clock.now });

    recorder.recordCharacterCount(3);
    recorder.recordPaste('blocked by the character limit');
    clock.advance(PASTE_CONFIRM_MS + 1);
    recorder.recordCharacterCount(4);

    expect(recorder.finish()?.summary).toMatchObject({ pasteCount: 0, pastedChars: 0, typedChars: 4 });
  });

  it('treats text pasted over a selection as a replacement', () => {
    const clock = createClock();
    const recorder = new WritingProcessRecorder({ now: clock.now });

    recorder.recordCharacterCount(20);
    recorder.recordPaste('0123456789');
    recorder.recordCharacterCount(25);

    expect(recorder.finish()?.summary).toMatchObject({ pastedChars: 10, deletedChars: 5, typedChars: 20 });
  });

  it('counts only short gaps as active time and long breaks as new sessions', () => {
    const clock = createClock();
    const recorder = new WritingProcessRecorder({ now: clock.now });

    recorder.recordCharacterCount(1);
    clock.advance(10_000);
    recorder.recordCharacterCount(2);
    clock.advance(ACTIVE_GAP_MS + 1);
    recorder.recordCharacterCount(3);
    clock.advance(SESSION_GAP_MS + 1);
    recorder.recordCharacterCount(4);

    const summary = recorder.finish()?.summary;

    expect(summary?.activeMs).toBe(10_000);
    expect(summary?.sessionCount).toBe(2);
    expect(summary?.elapsedMs).toBe(10_000 + ACTIVE_GAP_MS + 1 + SESSION_GAP_MS + 1);
  });

  it('counts each run of deletions as one revision', () => {
    const clock = createClock();
    const recorder = new WritingProcessRecorder({ now: clock.now });

    recorder.recordCharacterCount(30);
    clock.advance(500);
    recorder.recordCharacterCount(29);
    clock.advance(500);
    recorder.recordCharacterCount(28);
    clock.advance(500);
    recorder.recordCharacterCount(35);
    clock.advance(500);
    recorder.recordCharacterCount(30);

    expect(recorder.finish()?.summary.revisionCount).toBe(2);
  });

  it('measures time away from the page once writing started', () => {
    const clock = createClock();
    const recorder = new WritingProcessRecorder({ now: clock.now });

    recorder.recordFocusLoss();
    recorder.recordFocusReturn(clock.advance(5_000));
    recorder.recordCharacterCount(10);
    recorder.recordFocusLoss(clock.advance(1_000));
    recorder.recordFocusLoss(clock.advance(1_000));
    recorder.recordFocusReturn(clock.advance(3_000));
    recorder.recordFocusLoss(clock.advance(1_000));

    const summary = recorder.finish(clock.advance(2_000))?.summary;

    expect(summary?.focusLossCount).toBe(2);
    expect(summary?.focusAwayMs).toBe(6_000);
  });

  it('keeps the timeline within the contract limit and ends at the final count', () => {
    const clock = createClock();
    const recorder = new WritingProcessRecorder({ now: clock.now });

    for (let count = 1; count <= 3_000; count++) {
      clock.advance(200);
      recorder.recordCharacterCount(count);
    }

    const timeline = recorder.finish(clock.advance(1_000))?.timeline ?? [];

    expect(timeline.length).toBeLessThanOrEqual(240);
    expect(timeline[0]).toEqual({ atMs: 0, chars: 0 });
    expect(timeline[timeline.length - 1].chars).toBe(3_000);
    expect(timeline.every((point, index) => index === 0 || point.atMs >= timeline[index - 1].atMs)).toBe(true);
  });
});

describe('downsampleTimeline', () => {
  it('keeps the first and last points', () => {
    const points = Array.from({ length: 1_000 }, (_, index) => ({ atMs: index, chars: index }));
    const sampled = downsampleTimeline(points, 240);

    expect(sampled).toHaveLength(240);
    expect(sampled[0]).toEqual(points[0]);
    expect(sampled[239]).toEqual(points[999]);
  });

  it('returns short timelines unchanged', () => {
    const points = [{ atMs: 0, chars: 0 }];

    expect(downsampleTimeline(points, 240)).toBe(points);
  });
});

describe('WritingTraceSession', () => {
  it('keeps one recorder per question and sends traces only for answered questions with activity', () => {
    const clock = createClock();
    const session = new WritingTraceSession(clock.now);

    session.recorderFor(1).recordCharacterCount(12);
    session.recorderFor(2);
    session.recorderFor(3).recordCharacterCount(4);

    expect(session.recorderFor(1)).toBe(session.recorderFor(1));

    const traces = session.collect([1, 2]);

    expect(traces.map((trace) => trace.questionId)).toEqual([1]);
    expect(traces[0].summary.finalChars).toBe(12);
  });

  it('starts over after a reset', () => {
    const session = new WritingTraceSession();

    session.recorderFor(1).recordCharacterCount(12);
    session.reset();

    expect(session.collect([1])).toEqual([]);
  });
});
