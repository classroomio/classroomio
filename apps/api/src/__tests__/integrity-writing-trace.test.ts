import { describe, expect, it } from 'vitest';

import { DEFAULT_INTEGRITY_ORG_POLICY, resolveIntegrityExercisePolicy } from '@cio/core/services/integrity/policy';
import { locateWritingTracePastes, prepareWritingTrace } from '@cio/core/services/integrity/writing-trace';

const SUMMARY = {
  activeMs: 1,
  elapsedMs: 1,
  typedChars: 0,
  pastedChars: 0,
  deletedChars: 0,
  pasteCount: 0,
  largestPasteChars: 0,
  focusLossCount: 0,
  focusAwayMs: 0,
  revisionCount: 0,
  sessionCount: 1,
  finalChars: 0
};

describe('locateWritingTracePastes', () => {
  it('finds a paste regardless of case and whitespace and returns offsets into the answer text', () => {
    const answer = 'Intro line.\nThe Quick  brown fox\njumps over the lazy dog.';
    const [paste] = locateWritingTracePastes(answer, [
      { atMs: 5, chars: 44, text: 'the quick brown fox jumps over the lazy dog.' }
    ]);

    expect(answer.slice(paste.start!, paste.end!)).toBe('The Quick  brown fox\njumps over the lazy dog.');
    expect(paste).toMatchObject({ atMs: 5, chars: 44 });
  });

  it('gives each repeated paste its own occurrence and marks a deleted paste as not found', () => {
    const answer = 'same words here. same words here.';
    const pastes = locateWritingTracePastes(answer, [
      { atMs: 1, chars: 16, text: 'same words here.' },
      { atMs: 2, chars: 16, text: 'same words here.' },
      { atMs: 3, chars: 9, text: 'gone text' }
    ]);

    expect(pastes.map((paste) => paste.start)).toEqual([0, 17, null]);
    expect(pastes[2].end).toBeNull();
  });

  it('locates a long paste edited in the middle by its unchanged head and tail', () => {
    const head = 'This long pasted passage starts with a sentence that nobody edits at all, ';
    const tail = 'and it ends with another sentence that also stays exactly as it was pasted.';
    const answer = `Mine. ${head}a middle part the student rewrote, ${tail}`;
    const [paste] = locateWritingTracePastes(answer, [
      { atMs: 1, chars: 200, text: `${head}an original middle part, ${tail}` }
    ]);

    expect(paste.start).toBe(answer.indexOf(head));
    expect(paste.end).toBe(answer.length);
  });
});

describe('prepareWritingTrace', () => {
  it('keeps traces of essays only and drops paste text', () => {
    const trace = {
      questionId: 1,
      summary: SUMMARY,
      pastes: [{ atMs: 3, chars: 5, text: 'Hello' }],
      timeline: [
        { atMs: 9, chars: 5 },
        { atMs: 1, chars: 1 }
      ]
    };

    const essay = prepareWritingTrace(trace, { type: 'TEXTAREA', text: '<p>Hello world</p>' });
    const shortAnswer = prepareWritingTrace(trace, { type: 'SHORT_ANSWER', text: 'Hello' });

    expect(essay?.pasteSpans).toEqual([{ atMs: 3, chars: 5, start: 0, end: 5 }]);
    expect(essay?.timeline.map((point) => point.atMs)).toEqual([1, 9]);
    expect(JSON.stringify(essay)).not.toContain('"text"');
    expect(shortAnswer).toBeNull();
  });
});

describe('phase two exercise policy', () => {
  const settings = {
    exerciseId: 'e1',
    enabled: null,
    studentVisibility: null,
    indexSubmissions: null,
    referenceText: null,
    draftChecksEnabled: false,
    webSourcesEnabled: null,
    processEvidenceEnabled: true,
    lastRecheckAt: null,
    dueRecheckedFor: null,
    createdAt: '',
    updatedAt: ''
  };

  it('records writing-process evidence only when the organization allows it and the exercise opts in', () => {
    const orgOn = { ...DEFAULT_INTEGRITY_ORG_POLICY, enabled: true, processEvidenceEnabled: true };

    expect(resolveIntegrityExercisePolicy(orgOn, settings).processEvidenceEnabled).toBe(true);
    expect(resolveIntegrityExercisePolicy(orgOn, null).processEvidenceEnabled).toBe(false);
    expect(
      resolveIntegrityExercisePolicy({ ...orgOn, processEvidenceEnabled: false }, settings).processEvidenceEnabled
    ).toBe(false);
    expect(resolveIntegrityExercisePolicy({ ...orgOn, enabled: false }, settings).processEvidenceEnabled).toBe(false);
  });

  it('lets an exercise turn web sources off but never on without the organization', () => {
    const orgWeb = { ...DEFAULT_INTEGRITY_ORG_POLICY, enabled: true, webSourcesEnabled: true };

    expect(resolveIntegrityExercisePolicy(orgWeb, settings).webSourcesEnabled).toBe(true);
    expect(resolveIntegrityExercisePolicy(orgWeb, { ...settings, webSourcesEnabled: false }).webSourcesEnabled).toBe(
      false
    );
    expect(
      resolveIntegrityExercisePolicy(DEFAULT_INTEGRITY_ORG_POLICY, { ...settings, webSourcesEnabled: true })
        .webSourcesEnabled
    ).toBe(false);
  });
});
