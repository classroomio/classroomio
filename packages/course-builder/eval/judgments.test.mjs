import { describe, expect, it } from 'vitest';

import { fingerprintOf, retainedJudgments, STALE_REASON } from './judgments.mjs';

const verdicts = [{ text: 'A claim', verdict: 'grounded' }];

describe('fingerprintOf', () => {
  it('changes when a source changes under the same URL', () => {
    const lesson = { key: 'L1', blocks: [] };
    const before = fingerprintOf({ lesson, sources: [{ url: 'https://x.test/a', blocks: ['old'] }] });
    const after = fingerprintOf({ lesson, sources: [{ url: 'https://x.test/a', blocks: ['new'] }] });

    expect(before).not.toBe(after);
    expect(before).toBe(fingerprintOf({ lesson, sources: [{ url: 'https://x.test/a', blocks: ['old'] }] }));
  });
});

describe('retainedJudgments', () => {
  it('keeps an earlier failure of a lesson outside the retry selection', () => {
    const earlier = { byLesson: {}, failed: [{ lesson: 'L2', reason: 'timeout' }], fingerprints: {} };

    expect(retainedJudgments(earlier, new Set(['L1']), {}).failed).toEqual([{ lesson: 'L2', reason: 'timeout' }]);
  });

  it('drops the earlier failure of a lesson being judged again', () => {
    const earlier = { byLesson: {}, failed: [{ lesson: 'L1', reason: 'timeout' }] };

    expect(retainedJudgments(earlier, new Set(['L1']), {}).failed).toEqual([]);
  });

  it('keeps a verdict only while the lesson fingerprint matches', () => {
    const earlier = { byLesson: { L2: verdicts, L3: verdicts }, failed: [], fingerprints: { L2: 'same', L3: 'old' } };
    const retained = retainedJudgments(earlier, new Set(['L1']), { L2: 'same', L3: 'new' });

    expect(retained.byLesson).toEqual({ L2: verdicts });
    expect(retained.failed).toEqual([{ lesson: 'L3', reason: STALE_REASON }]);
  });

  it('treats a verdict stored without a fingerprint as stale', () => {
    const retained = retainedJudgments({ byLesson: { L2: verdicts } }, new Set(['L1']), { L2: 'any' });

    expect(retained.byLesson).toEqual({});
    expect(retained.failed).toEqual([{ lesson: 'L2', reason: STALE_REASON }]);
  });
});
