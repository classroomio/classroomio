import { describe, expect, it } from 'vitest';

import { mergedReport } from './rejudge-report.mjs';

const judge = { model: 'claude-opus-5-5', effort: 'medium' };

describe('mergedReport', () => {
  it('replaces the retried plan and keeps the earlier success of another plan', () => {
    const previous = { judge, rows: [{ file: 'a.json', after: 0.8 }], failed: [{ file: 'b.json', reason: 'timeout' }] };
    const report = mergedReport(previous, judge, ['b.json'], [{ file: 'b.json', after: 0.7 }], []);

    expect(report).toEqual({
      judge,
      rows: [
        { file: 'a.json', after: 0.8 },
        { file: 'b.json', after: 0.7 }
      ],
      failed: []
    });
  });

  it('drops entries a different judge wrote', () => {
    const previous = { judge: { model: 'other', effort: 'low' }, rows: [{ file: 'a.json', after: 0.8 }], failed: [] };

    expect(mergedReport(previous, judge, ['b.json'], [], []).rows).toEqual([]);
  });

  it('writes the run alone when there is no earlier report', () => {
    expect(mergedReport(null, judge, ['a.json'], [{ file: 'a.json', after: 1 }], [])).toEqual({
      judge,
      rows: [{ file: 'a.json', after: 1 }],
      failed: []
    });
  });
});
